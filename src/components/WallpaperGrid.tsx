import { useCallback, useMemo, useState } from 'react'
import {
  closestCenter,
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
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
  editMode?: boolean
  selectedIds?: ReadonlySet<string>
  onToggleSelect?: (wallpaper: WallpaperItem) => void
}

interface PositionedWallpaper {
  wallpaper: WallpaperItem
  originalIndex: number
}

interface SwappableCardProps {
  wallpaper: WallpaperItem
  eager: boolean
  isSaved: boolean
  isMenuOpen: boolean
  isDropTarget: boolean
  draggable: boolean
  editMode: boolean
  isSelected: boolean
  onSelect: (wallpaper: WallpaperItem) => void
  onToggleSelect?: (wallpaper: WallpaperItem) => void
  onToggleSave: (wallpaper: WallpaperItem) => void
  onToggleMenu: (wallpaperId: string | null) => void
  onHide: (wallpaper: WallpaperItem) => void
  onShare: (wallpaper: WallpaperItem) => void
  onDownload: (wallpaper: WallpaperItem) => void
}

const swapCollisionDetection: CollisionDetection = (args) => {
  const pointerHits = pointerWithin(args)
  return pointerHits.length > 0 ? pointerHits : closestCenter(args)
}

function SwappableWallpaperItem({
  wallpaper,
  eager,
  isSaved,
  isMenuOpen,
  isDropTarget,
  draggable,
  editMode,
  isSelected,
  onSelect,
  onToggleSelect,
  onToggleSave,
  onToggleMenu,
  onHide,
  onShare,
  onDownload,
}: SwappableCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef: setDraggableRef,
    isDragging,
  } = useDraggable({
    id: wallpaper.id,
    disabled: !draggable,
  })

  const { setNodeRef: setDroppableRef } = useDroppable({
    id: wallpaper.id,
    disabled: !draggable,
  })

  const setCombinedRef = useCallback(
    (node: HTMLDivElement | null) => {
      setDraggableRef(node)
      setDroppableRef(node)
    },
    [setDraggableRef, setDroppableRef],
  )

  return (
    <div
      ref={setCombinedRef}
      style={{ touchAction: draggable ? 'none' : undefined }}
      className={`w-full ${isMenuOpen ? 'relative z-30' : isDropTarget ? 'relative z-20' : 'relative'}`}
      {...(draggable ? attributes : undefined)}
      {...(draggable ? listeners : undefined)}
    >
      <WallpaperCard
        wallpaper={wallpaper}
        eager={eager}
        isSaved={isSaved}
        isMenuOpen={isMenuOpen}
        isDragging={isDragging}
        isDropTarget={isDropTarget}
        draggable={draggable}
        editMode={editMode}
        isSelected={isSelected}
        onSelect={onSelect}
        onToggleSelect={onToggleSelect}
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
  editMode = false,
  selectedIds,
  onToggleSelect,
}: WallpaperGridProps) {
  const columnCount = useColumnCount()
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [activeDragId, setActiveDragId] = useState<string | null>(null)
  const [overDragId, setOverDragId] = useState<string | null>(null)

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
    setOverDragId(null)
  }

  const handleDragOver = (event: DragOverEvent) => {
    setOverDragId(event.over ? String(event.over.id) : null)
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveDragId(null)
    setOverDragId(null)

    if (!over || active.id === over.id || !onReorder) return

    const indexA = itemIds.indexOf(String(active.id))
    const indexB = itemIds.indexOf(String(over.id))
    if (indexA === -1 || indexB === -1) return

    // Direct 1-to-1 swap: only indexA and indexB exchange places; every other card stays stationary.
    const nextOrder = [...itemIds]
    const temp = nextOrder[indexA]
    nextOrder[indexA] = nextOrder[indexB]
    nextOrder[indexB] = temp
    onReorder(nextOrder)
  }

  const handleDragCancel = () => {
    setActiveDragId(null)
    setOverDragId(null)
  }

  const masonryContent = (
    <div className="flex w-full items-start gap-3">
      {columns.map((column, colIdx) => (
        <div key={colIdx} className="flex min-w-0 flex-1 flex-col gap-3">
          {column.map(({ wallpaper, originalIndex }) => (
            <SwappableWallpaperItem
              key={wallpaper.id}
              wallpaper={wallpaper}
              eager={originalIndex < eagerCount}
              isSaved={savedIds.has(wallpaper.id)}
              isMenuOpen={openMenuId === wallpaper.id}
              isDropTarget={Boolean(
                activeDragId && overDragId === wallpaper.id && activeDragId !== wallpaper.id,
              )}
              draggable={draggable}
              editMode={editMode}
              isSelected={Boolean(selectedIds?.has(wallpaper.id))}
              onSelect={(item) => {
                setOpenMenuId(null)
                onSelect(item)
              }}
              onToggleSelect={onToggleSelect}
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
          collisionDetection={swapCollisionDetection}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          {masonryContent}

          <DragOverlay dropAnimation={null}>
            {activeDragWallpaper ? (
              <div
                style={{
                  aspectRatio: `${activeDragWallpaper.width} / ${activeDragWallpaper.height}`,
                }}
                className="w-full scale-[1.03] cursor-grabbing overflow-hidden rounded-[2px] bg-[#0d0d0d] shadow-2xl ring-1 ring-white/30"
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
