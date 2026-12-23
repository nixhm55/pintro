import { type CSSProperties, useMemo, useState } from 'react'
import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { WallpaperItem } from '../data/wallpapers'
import { useColumnCount } from '../utils/wallpaperActions'
import { WallpaperCard } from './WallpaperCard'

export interface WallpaperGridProps {
  wallpapers: readonly WallpaperItem[]
  savedIds: ReadonlySet<string>
  onSelect: (wallpaper: WallpaperItem) => void
  onToggleSave: (wallpaper: WallpaperItem) => void
  onHide: (wallpaper: WallpaperItem) => void
  onShare: (wallpaper: WallpaperItem) => void
  onDownload: (wallpaper: WallpaperItem) => void
  eagerCount?: number
  draggable?: boolean
  onReorder?: (nextOrderIds: string[]) => void
}

interface PositionedWallpaper {
  wallpaper: WallpaperItem
  originalIndex: number
}

interface SortableCardProps {
  wallpaper: WallpaperItem
  eager: boolean
  isSaved: boolean
  isMenuOpen: boolean
  draggable: boolean
  onSelect: (wallpaper: WallpaperItem) => void
  onToggleSave: (wallpaper: WallpaperItem) => void
  onToggleMenu: (wallpaperId: string | null) => void
  onHide: (wallpaper: WallpaperItem) => void
  onShare: (wallpaper: WallpaperItem) => void
  onDownload: (wallpaper: WallpaperItem) => void
}

function SortableWallpaperItem({
  wallpaper,
  eager,
  isSaved,
  isMenuOpen,
  draggable,
  onSelect,
  onToggleSave,
  onToggleMenu,
  onHide,
  onShare,
  onDownload,
}: SortableCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: wallpaper.id,
    disabled: !draggable,
    transition: {
      duration: 220,
      easing: 'cubic-bezier(0.2, 0, 0, 1)',
    },
  })

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    touchAction: draggable ? 'none' : undefined,
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`w-full ${isMenuOpen ? 'relative z-30' : 'relative z-0'}`}
      {...(draggable ? attributes : undefined)}
      {...(draggable ? listeners : undefined)}
    >
      <WallpaperCard
        wallpaper={wallpaper}
        eager={eager}
        isSaved={isSaved}
        isMenuOpen={isMenuOpen}
        isDragging={isDragging}
        draggable={draggable}
        onSelect={onSelect}
        onToggleSave={onToggleSave}
        onToggleMenu={onToggleMenu}
        onHide={onHide}
        onShare={onShare}
        onDownload={onDownload}
      />
    </div>
  )
}

export function WallpaperGrid({
  wallpapers,
  savedIds,
  onSelect,
  onToggleSave,
  onHide,
  onShare,
  onDownload,
  eagerCount = 8,
  draggable = false,
  onReorder,
}: WallpaperGridProps) {
  const columnCount = useColumnCount()
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [activeDragId, setActiveDragId] = useState<string | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 6,
      },
    }),
  )

  const itemIds = useMemo(() => wallpapers.map((item) => item.id), [wallpapers])

  // Row-major modulo distribution preserves exact arranged order across columns
  // while letting every image tuck tightly underneath the one above with uniform 12px gaps.
  const columns = useMemo(() => {
    const buckets: PositionedWallpaper[][] = Array.from({ length: columnCount }, () => [])
    for (let i = 0; i < wallpapers.length; i++) {
      buckets[i % columnCount].push({
        wallpaper: wallpapers[i],
        originalIndex: i,
      })
    }
    return buckets
  }, [wallpapers, columnCount])

  const activeDragWallpaper = useMemo(() => {
    if (!activeDragId) return null
    return wallpapers.find((item) => item.id === activeDragId) ?? null
  }, [activeDragId, wallpapers])

  const handleDragStart = (event: DragStartEvent) => {
    setOpenMenuId(null)
    setActiveDragId(String(event.active.id))
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveDragId(null)

    if (!over || active.id === over.id || !onReorder) return

    const oldIndex = itemIds.indexOf(String(active.id))
    const newIndex = itemIds.indexOf(String(over.id))
    if (oldIndex === -1 || newIndex === -1) return

    onReorder(arrayMove(itemIds, oldIndex, newIndex))
  }

  const handleDragCancel = () => {
    setActiveDragId(null)
  }

  const masonryContent = (
    <div className="flex w-full items-start gap-3">
      {columns.map((column, colIdx) => (
        <div key={colIdx} className="flex min-w-0 flex-1 flex-col gap-3">
          {column.map(({ wallpaper, originalIndex }) => (
            <SortableWallpaperItem
              key={wallpaper.id}
              wallpaper={wallpaper}
              eager={originalIndex < eagerCount}
              isSaved={savedIds.has(wallpaper.id)}
              isMenuOpen={openMenuId === wallpaper.id}
              draggable={draggable}
              onSelect={(item) => {
                setOpenMenuId(null)
                onSelect(item)
              }}
              onToggleSave={onToggleSave}
              onToggleMenu={setOpenMenuId}
              onHide={onHide}
              onShare={onShare}
              onDownload={onDownload}
            />
          ))}
        </div>
      ))}
    </div>
  )

  return (
    <section
      aria-label="Wallpaper gallery"
      className="mx-auto w-full px-4 pb-3 sm:px-6 sm:pb-4"
    >
      {draggable ? (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <SortableContext items={itemIds} strategy={rectSortingStrategy}>
            {masonryContent}
          </SortableContext>

          <DragOverlay
            dropAnimation={{
              duration: 220,
              easing: 'cubic-bezier(0.2, 0, 0, 1)',
            }}
          >
            {activeDragWallpaper ? (
              <div
                style={{
                  aspectRatio: `${activeDragWallpaper.width} / ${activeDragWallpaper.height}`,
                }}
                className="w-full scale-[1.03] cursor-grabbing overflow-hidden rounded-[2px] bg-[#0d0d0d] shadow-2xl ring-1 ring-white/25"
              >
                <img
                  src={activeDragWallpaper.thumbSrc}
                  alt={activeDragWallpaper.title}
                  draggable={false}
                  className="block h-full w-full object-cover"
                />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      ) : (
        masonryContent
      )}
    </section>
  )
}
