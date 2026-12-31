import s from "./Skeleton.module.css";

/** Loading placeholders shaped like the content they stand in for. */
export function PostSkeletons({ count = 3 }: { count?: number }) {
  return (
    <div role="status" className={s.stack}>
      <span className="sr-only">Loading posts…</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={s.post} aria-hidden>
          <div className={s.row}>
            <span className={s.avatar} />
            <span className={s.lines}>
              <span className={s.bar} style={{ width: "38%" }} />
              <span className={s.bar} style={{ width: "24%" }} />
            </span>
          </div>
          <span className={s.bar} style={{ width: "52%", height: 18 }} />
          <div className={s.row}>
            {[76, 92, 48].map((w) => (
              <span key={w} className={s.block} style={{ width: w }} />
            ))}
          </div>
          <span className={s.bar} style={{ width: "100%", height: 1 }} />
          <span className={s.bar} style={{ width: "88%" }} />
          <span className={s.bar} style={{ width: "80%" }} />
        </div>
      ))}
    </div>
  );
}

export function PanelSkeleton({ height, label }: { height: number; label?: string }) {
  return (
    <div className={s.panel} style={{ minHeight: height }} role={label ? "status" : undefined}>
      {label && <span className="sr-only">{label}</span>}
      <span className={s.bar} style={{ width: "34%", height: 18 }} />
      <span className={s.fill} />
    </div>
  );
}
