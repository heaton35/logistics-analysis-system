/**
 * 下拉刷新 —— 移动端典型的「顶部下拉刷新」手势
 * 仅在滚动容器处于顶部（scrollTop<=0）且用户向下拉动时触发；桌面鼠标不触发。
 * 指示器固定在内容顶部，随下拉距离展开，达到阈值释放后执行 onRefresh 并显示加载态。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';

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

function Spinner() {
  return (
    <span
      style={{
        width: 16,
        height: 16,
        border: '2px solid var(--td-component-stroke)',
        borderTopColor: 'var(--td-brand-color)',
        borderRadius: '50%',
        display: 'inline-block',
        animation: 'ls-ptr-spin 0.7s linear infinite',
      }}
    />
  );
}

export function PullToRefresh({
  onRefresh,
  children,
}: {
  onRefresh: () => void | Promise<void>;
  children: ReactNode;
}) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const startY = useRef(0);
  const atTop = useRef(false);
  const pulling = useRef(false);
  const pullRef = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const style = document.createElement('style');
    style.textContent = '@keyframes ls-ptr-spin{to{transform:rotate(360deg)}}';
    document.head.appendChild(style);
    return () => {
      document.head.removeChild(style);
    };
  }, []);

  const onTouchStart = (e: React.TouchEvent) => {
    const sp = getScrollParent(rootRef.current);
    const top = sp && sp !== window ? (sp as HTMLElement).scrollTop <= 0 : window.scrollY <= 0;
    atTop.current = top;
    startY.current = e.touches[0].clientY;
    pulling.current = false;
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (!atTop.current) return;
    const dy = e.touches[0].clientY - startY.current;
    if (dy <= 0) {
      if (pullRef.current !== 0) {
        pullRef.current = 0;
        setPull(0);
      }
      return;
    }
    // 若容器已开始纵向滚动，放弃下拉
    const sp = getScrollParent(rootRef.current);
    if (sp && sp !== window && (sp as HTMLElement).scrollTop > 0) {
      atTop.current = false;
      return;
    }
    pulling.current = true;
    setDragging(true);
    const next = Math.min(90, dy * 0.5);
    pullRef.current = next;
    setPull(next);
  };

  const onTouchEnd = async () => {
    if (!pulling.current) return;
    pulling.current = false;
    setDragging(false);
    const reached = pullRef.current > 50;
    if (reached) {
      setRefreshing(true);
      setPull(44);
      try {
        await onRefresh();
      } finally {
        setRefreshing(false);
        pullRef.current = 0;
        setPull(0);
      }
    } else {
      pullRef.current = 0;
      setPull(0);
    }
  };

  const label = refreshing ? '刷新中…' : pull > 50 ? '释放立即刷新' : '下拉刷新';

  return (
    <div ref={rootRef} className="ls-ptr">
      <div className="ls-ptr-indicator" style={{ height: Math.max(pull, refreshing ? 44 : 0) }}>
        {refreshing ? <Spinner /> : <span>{label}</span>}
      </div>
      <div
        style={{
          transform: `translateY(${pull}px)`,
          transition: dragging ? 'none' : 'transform .22s ease',
        }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {children}
      </div>
    </div>
  );
}
