/**
 * 左滑手势行 —— 移动端典型的「滑动揭示操作」交互
 * 仅响应触摸事件（桌面鼠标不触发），不影响 PC 端既有按钮交互。
 *  - 左滑揭示右侧操作区（如 编辑 / 删除）；
 *  - 滑动超过阈值自动吸附展开，否则回弹；
 *  - 所在滚动容器发生滚动时自动收起，避免遮挡。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { isCoarsePointer } from './ui/Primitives';

export interface SwipeAction {
  key: string;
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  onClick: () => void;
}

function getScrollParent(node: HTMLElement | null): HTMLElement | Window | null {
  let el: HTMLElement | null = node?.parentElement ?? null;
  while (el) {
    const s = getComputedStyle(el);
    const scrollable = /auto|scroll/.test(s.overflowY) || /auto|scroll/.test(s.overflow);
    if (scrollable && el.scrollHeight > el.clientHeight + 1) return el;
    el = el.parentElement;
  }
  return null;
}

export function SwipeRow({
  children,
  actions,
  threshold = 56,
}: {
  children: ReactNode;
  actions: SwipeAction[];
  threshold?: number;
}) {
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(false);
  const start = useRef({ x: 0, y: 0, active: false, decided: false, horizontal: false });
  const rootRef = useRef<HTMLDivElement>(null);
  const actionWidth = actions.length * 76;
  const coarse = isCoarsePointer();

  // 桌面（fine pointer）无触摸手势：不渲染滑动操作面板，直接返回内容。
  // 卡片本身已带有可见的「编辑 / 复制 / 删除」按钮，左滑手势仅在移动端有意义。
  if (!coarse) return <>{children}</>;

  // 滚动时自动收起，避免遮挡其它内容
  useEffect(() => {
    const sp = getScrollParent(rootRef.current);
    if (!sp) return;
    const onScroll = () => {
      if (open) {
        setOpen(false);
        setOffset(0);
      }
    };
    sp.addEventListener('scroll', onScroll, { passive: true });
    return () => sp.removeEventListener('scroll', onScroll);
  }, [open]);

  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    start.current = { x: t.clientX, y: t.clientY, active: true, decided: false, horizontal: false };
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (!start.current.active) return;
    const t = e.touches[0];
    const dx = t.clientX - start.current.x;
    const dy = t.clientY - start.current.y;
    if (!start.current.decided) {
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        start.current.decided = true;
        start.current.horizontal = Math.abs(dx) > Math.abs(dy);
      } else {
        return;
      }
    }
    if (start.current.horizontal) {
      // 仅处理横向：配合 CSS touch-action: pan-y，纵向滚动交给浏览器
      let nx = open ? dx - actionWidth : dx;
      nx = Math.max(-actionWidth, Math.min(0, nx));
      setOffset(nx);
    }
  };

  const onTouchEnd = () => {
    if (!start.current.active) return;
    start.current.active = false;
    if (!start.current.horizontal) return;
    setOffset((cur) => {
      if (cur <= -threshold) {
        setOpen(true);
        return -actionWidth;
      }
      setOpen(false);
      return 0;
    });
  };

  return (
    <div ref={rootRef} className="ls-swipe">
      <div className="ls-swipe-actions" aria-hidden={!open}>
        {actions.map((a) => (
          <button
            key={a.key}
            type="button"
            className={`ls-swipe-action${a.danger ? ' danger' : ''}`}
            onClick={() => {
              a.onClick();
              setOpen(false);
              setOffset(0);
            }}
          >
            {a.icon}
            <span>{a.label}</span>
          </button>
        ))}
      </div>
      <div
        className="ls-swipe-content"
        style={{
          transform: `translateX(${offset}px)`,
          transition: start.current.active ? 'none' : 'transform .2s ease',
          touchAction: 'pan-y',
        }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onClickCapture={() => {
          if (open) {
            setOpen(false);
            setOffset(0);
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}
