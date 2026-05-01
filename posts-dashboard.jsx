// =====================================================================
// Bastion FSP · Posts Dashboard view
// =====================================================================
// SaaS master/detail layout. Left column: searchable list of all 15
// posts with status pills. Right column: detail panel showing the
// selected post — header, status, stock & burn projection, scheduled
// deliveries, recent events.
//
// Design discipline:
// - Honest empty states for posts the scenario doesn't track. We don't
//   invent data. Untracked posts get a clear "no projection in this
//   scenario" panel rather than fabricated numbers.
// - URL hash routing. /#/posts/POST-013 deep-links to that post.
//   Important for sharing screenshots, methodology references, etc.
// - All numbers trace back to data files. Same provenance discipline
//   as the Overview view; the dashboard surfaces the same data layer.
// =====================================================================

const { useState: useStateD, useMemo: useMemoD, useEffect: useEffectD } = React;
const { StatusPill: StatusPillD, computeWorldState: cwsD } = window;

// ---------- Helpers ----------

function findPost(data, postId) {
  return data.posts.posts.find(p => p.post_id === postId);
}

function deliveriesForPost(scenario, postId) {
  const all = scenario.scheduled_deliveries ?? [];
  return all.filter(d => d.destination_post_id === postId);
}

function deliveriesAcrossScenario(scenario) {
  return scenario.scheduled_deliveries ?? [];
}

function deliveryStatusToday(delivery, day) {
  // Resolve a delivery's effective status given the current day. If actual_arrival_day
  // is set and we've passed it, it's delivered. If we're past dispatch_day but before eta_day,
  // it's in transit. Before dispatch_day, scheduled.
  const { dispatch_day, eta_day, actual_arrival_day, status } = delivery;
  if (actual_arrival_day != null && day >= actual_arrival_day) {
    return status === "delivered_late" ? "delivered_late" : "delivered";
  }
  if (day >= dispatch_day && day < (actual_arrival_day ?? eta_day)) {
    return status === "in_transit" ? "in_transit" : (status === "delivered" ? "in_transit" : status);
  }
  return "scheduled";
}

function relativeDayLabel(currentDay, targetDay) {
  if (targetDay == null) return "—";
  const diff = targetDay - currentDay;
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff === -1) return "yesterday";
  if (diff > 0) return `in ${diff}d`;
  return `${-diff}d ago`;
}

// ---------- Hash routing ----------

function useHashSelectedPost(defaultId) {
  const [postId, setPostId] = useStateD(() => {
    const m = window.location.hash.match(/#\/posts\/(POST-\d+)/);
    return m ? m[1] : defaultId;
  });
  useEffectD(() => {
    function onHash() {
      const m = window.location.hash.match(/#\/posts\/(POST-\d+)/);
      if (m && m[1] !== postId) setPostId(m[1]);
    }
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [postId]);
  function setSelected(id) {
    setPostId(id);
    if (id) window.location.hash = `#/posts/${id}`;
    else window.location.hash = `#/posts`;
  }
  return [postId, setSelected];
}

// =====================================================================
// Main: PostsDashboard
// =====================================================================
function PostsDashboard({ data, scenario, worldState }) {
  const [selectedId, setSelectedId] = useHashSelectedPost(scenario.focal_post_projection?.post_id ?? "POST-013");
  const [filter, setFilter] = useStateD("");

  // Sort: tracked first (by status severity), then untracked (by altitude desc as a tiebreaker)
  const ranked = useMemoD(() => {
    return [...data.posts.posts].sort((a, b) => {
      const ta = worldState.post_states.has(a.post_id);
      const tb = worldState.post_states.has(b.post_id);
      if (ta !== tb) return ta ? -1 : 1;
      const sa = worldState.post_states.get(a.post_id)?.status ?? "ok";
      const sb = worldState.post_states.get(b.post_id)?.status ?? "ok";
      const STATUS_PRI = window.STATUS_PRIORITY;
      const ds = STATUS_PRI[sb] - STATUS_PRI[sa];
      if (ds) return ds;
      return b.altitude_m - a.altitude_m;
    });
  }, [data, worldState]);

  const filtered = filter.trim()
    ? ranked.filter(p => {
        const q = filter.toLowerCase();
        return p.name.toLowerCase().includes(q)
            || p.post_id.toLowerCase().includes(q)
            || p.sub_sector.toLowerCase().includes(q);
      })
    : ranked;

  const selectedPost = findPost(data, selectedId);
  const selectedSnap = selectedId ? worldState.post_states.get(selectedId) : null;

  return (
    <div className="pd-shell">
      <PostsList
        posts={filtered}
        worldState={worldState}
        selectedId={selectedId}
        onSelect={setSelectedId}
        filter={filter}
        onFilter={setFilter}
        totalCount={ranked.length}
      />
      <PostDetail
        data={data}
        scenario={scenario}
        worldState={worldState}
        post={selectedPost}
        snap={selectedSnap}
      />
    </div>
  );
}

// =====================================================================
// Left: Posts list (master)
// =====================================================================
function PostsList({ posts, worldState, selectedId, onSelect, filter, onFilter, totalCount }) {
  const trackedCount = [...worldState.post_states.keys()].length;
  return (
    <aside className="pd-list">
      <div className="pd-list-head">
        <div className="pd-list-title">All posts</div>
        <div className="pd-list-meta">{trackedCount} tracked · {totalCount - trackedCount} static</div>
      </div>
      <div className="pd-search">
        <input
          type="text"
          placeholder="Search by name, ID, sub-sector…"
          value={filter}
          onChange={e => onFilter(e.target.value)}
        />
        {filter && <button className="pd-search-clear" onClick={() => onFilter("")}>×</button>}
      </div>
      <div className="pd-list-rows">
        {posts.map(p => {
          const snap = worldState.post_states.get(p.post_id);
          const tracked = !!snap;
          const status = snap?.status ?? "ok";
          const dts = snap?.days_to_stockout;
          const sel = p.post_id === selectedId;
          return (
            <button
              key={p.post_id}
              className={`pd-list-row ${sel ? "pd-list-row--sel" : ""} ${!tracked ? "pd-list-row--untracked" : ""}`}
              onClick={() => onSelect(p.post_id)}
            >
              <div className="pd-list-row-main">
                <div className="pd-list-row-name">{p.name}</div>
                <div className="pd-list-row-meta">
                  <span className="muted-mono">{p.post_id}</span>
                  <span className="dot-sep">·</span>
                  <span>{p.altitude_m.toLocaleString()}m</span>
                  <span className="dot-sep">·</span>
                  <span className="upper-xs">{p.altitude_band}</span>
                </div>
                <div className="pd-list-row-sub">{p.sub_sector.replace(/_/g, " ")}</div>
              </div>
              <div className="pd-list-row-r">
                {tracked
                  ? <>
                      <StatusPillD status={status} size="sm" />
                      {dts != null && <div className="pd-list-row-dts">{dts}d</div>}
                    </>
                  : <span className="pd-list-row-untracked-tag">static</span>
                }
              </div>
            </button>
          );
        })}
        {posts.length === 0 && (
          <div className="pd-empty-search">No posts match "{filter}"</div>
        )}
      </div>
    </aside>
  );
}

// =====================================================================
// Right: Post detail (detail)
// =====================================================================
function PostDetail({ data, scenario, worldState, post, snap }) {
  if (!post) {
    return (
      <main className="pd-detail">
        <div className="pd-empty pd-empty--big">
          <div className="pd-empty-title">Select a post</div>
          <div>Pick a forward post on the left to see status, stock, burn, and scheduled deliveries.</div>
        </div>
      </main>
    );
  }

  const tracked = !!snap;
  const deliveries = deliveriesForPost(scenario, post.post_id);
  const eventsForPost = (scenario.disruption_events ?? []).filter(e => {
    // Heuristic: events affecting this post mention it explicitly, or affect a route into it.
    const txt = (e.description ?? "").toLowerCase();
    if (txt.includes(post.name.toLowerCase()) || txt.includes(post.post_id.toLowerCase())) return true;
    if (e.route_impacts) {
      // If any closed edge in the route_impacts targets this post, count it.
      const edges = Object.keys(e.route_impacts).filter(k => k !== "implication");
      return edges.some(eid => post.primary_route_segments_outbound.some(seg => eid.includes(seg)));
    }
    return false;
  });

  return (
    <main className="pd-detail">
      <PostDetailHeader post={post} snap={snap} />
      <div className="pd-cards">
        <PostStatusCard post={post} snap={snap} worldState={worldState} scenario={scenario} />
        <PostStockCard post={post} snap={snap} worldState={worldState} scenario={scenario} tracked={tracked} />
        <PostDeliveriesCard deliveries={deliveries} day={worldState.day} post={post} />
        <PostEventsCard events={eventsForPost} day={worldState.day} />
      </div>
    </main>
  );
}

function PostDetailHeader({ post, snap }) {
  return (
    <div className="pd-detail-head">
      <div className="pd-detail-head-l">
        <div className="pd-detail-eyebrow">
          <span className="muted-mono">{post.post_id}</span>
          <span className="dot-sep">·</span>
          <span>{post.sub_sector.replace(/_/g, " ")}</span>
          <span className="dot-sep">·</span>
          <span className={`pd-grade pd-grade--${post.provenance_grade.toLowerCase()}`}>
            grade {post.provenance_grade}
          </span>
        </div>
        <h1 className="pd-detail-name">{post.name}</h1>
        <div className="pd-detail-meta">
          <span><strong>{post.altitude_m.toLocaleString()}m</strong> · {post.altitude_band}</span>
          <span className="dot-sep">·</span>
          <span>{post.notional_formation}</span>
          <span className="dot-sep">·</span>
          <span>Primary depot: <span className="muted-mono">{post.primary_depot}</span></span>
        </div>
      </div>
      <div className="pd-detail-head-r">
        {snap
          ? <StatusPillD status={snap.status} size="md" />
          : <span className="pd-untracked-pill">Not tracked in scenario</span>
        }
      </div>
    </div>
  );
}

function PostStatusCard({ post, snap, worldState, scenario }) {
  if (!snap) {
    return (
      <Card title="Status" subtitle="No projection">
        <div className="pd-empty">
          <div>This post is not in the focal projection for <strong>{scenario.title.split(";")[0]}</strong>.</div>
          <div className="pd-empty-tip">
            Switch to a scenario that tracks this post, or rely on the static post profile below for context.
          </div>
        </div>
        <div className="pd-static-block">
          <div className="pd-static-label">Consumption profile (from posts.json)</div>
          <div className="pd-static-text">{post.consumption_profile_hint}</div>
        </div>
      </Card>
    );
  }

  const burn = snap.daily_burn_L ? Math.round(snap.daily_burn_L) : null;
  return (
    <Card title="Status" subtitle={`As of Day ${worldState.day}`}>
      <div className="pd-stat-grid">
        <Stat label="Current status" value={<StatusPillD status={snap.status} size="md" />} />
        <Stat label="Days to stockout" value={snap.days_to_stockout != null ? <span className="pd-big-num">{snap.days_to_stockout}<span className="pd-unit">d</span></span> : "—"} />
        <Stat label="Daily burn" value={burn != null ? <span className="pd-big-num">{burn.toLocaleString()}<span className="pd-unit">L/day</span></span> : "—"} />
        <Stat label="Current stock" value={snap.kerosene_stock_L != null ? <span className="pd-big-num">{snap.kerosene_stock_L.toLocaleString()}<span className="pd-unit">L</span></span> : "—"} />
      </div>
      {snap.note && (
        <div className={`pd-note pd-note--${snap.is_anchor_day ? "anchor" : "interp"}`}>
          <span className="pd-note-tag">{snap.is_anchor_day ? "AUTHORED ANCHOR" : "INTERPOLATED"}</span>
          {snap.note}
        </div>
      )}
    </Card>
  );
}

function PostStockCard({ post, snap, worldState, scenario, tracked }) {
  if (!tracked) {
    return null; // covered by status card empty-state
  }

  // Build a 14-day forward projection by extending the burn rate.
  // Anchored to the current snap stock; we do NOT invent future deliveries here —
  // the deliveries card handles those. This is the "if no resupply" trajectory.
  const proj = useMemoD(() => {
    if (!snap || snap.kerosene_stock_L == null || !snap.daily_burn_L) return [];
    const out = [];
    let s = snap.kerosene_stock_L;
    for (let d = 0; d <= 14; d++) {
      out.push({ dayOffset: d, day: worldState.day + d, stock: Math.max(0, Math.round(s)) });
      s -= snap.daily_burn_L;
    }
    return out;
  }, [snap, worldState.day]);

  // Compute scale for a simple bar chart.
  const max = proj.length ? proj[0].stock : 1;
  const stockoutDay = proj.find(p => p.stock === 0);

  return (
    <Card
      title="Stock & burn — 14-day projection"
      subtitle={stockoutDay ? `Stockout at Day ${stockoutDay.day} (D+${stockoutDay.dayOffset})` : "No stockout in 14-day window"}
      tone={stockoutDay && stockoutDay.dayOffset <= 7 ? "critical" : stockoutDay ? "watch" : "ok"}
    >
      <div className="pd-projection">
        {proj.map((p, i) => {
          const h = max > 0 ? Math.max(2, Math.round((p.stock / max) * 64)) : 2;
          const isStockout = p.stock === 0;
          const isPast = p.dayOffset === 0;
          return (
            <div key={i} className="pd-proj-col">
              <div className="pd-proj-bar-wrap">
                <div
                  className={`pd-proj-bar ${isStockout ? "pd-proj-bar--out" : ""} ${isPast ? "pd-proj-bar--now" : ""}`}
                  style={{ height: `${h}px` }}
                  title={`Day ${p.day}: ${p.stock.toLocaleString()} L`}
                />
              </div>
              <div className={`pd-proj-day ${isPast ? "pd-proj-day--now" : ""}`}>
                {isPast ? "now" : `+${p.dayOffset}`}
              </div>
            </div>
          );
        })}
      </div>
      <div className="pd-projection-axis">
        <span>{proj[0]?.stock.toLocaleString()} L now</span>
        <span className="pd-projection-formula">
          burn = {Math.round(snap.daily_burn_L).toLocaleString()} L/day
        </span>
        <span>{proj[proj.length - 1]?.stock.toLocaleString()} L at D+14</span>
      </div>
      <div className="pd-projection-caveat">
        Trajectory shown <strong>without resupply</strong>. Scheduled deliveries (below) replenish stock when they arrive.
      </div>
    </Card>
  );
}

function PostDeliveriesCard({ deliveries, day, post }) {
  if (deliveries.length === 0) {
    return (
      <Card title="Scheduled deliveries" subtitle="None on file for this post in this scenario">
        <div className="pd-empty">
          No upcoming deliveries to <strong>{post.name}</strong> are scheduled in the current scenario's planning horizon.
        </div>
      </Card>
    );
  }

  // Sort: in-transit first, then scheduled by eta, then delivered most-recent
  const sorted = [...deliveries].sort((a, b) => {
    const sa = deliveryStatusToday(a, day);
    const sb = deliveryStatusToday(b, day);
    const order = { in_transit: 0, scheduled: 1, delivered_late: 2, delivered: 3 };
    if (order[sa] !== order[sb]) return order[sa] - order[sb];
    return (a.eta_day ?? 0) - (b.eta_day ?? 0);
  });

  const upcoming = sorted.filter(d => deliveryStatusToday(d, day) !== "delivered" && deliveryStatusToday(d, day) !== "delivered_late");
  const completed = sorted.filter(d => deliveryStatusToday(d, day) === "delivered" || deliveryStatusToday(d, day) === "delivered_late");

  return (
    <Card
      title="Scheduled deliveries"
      subtitle={`${upcoming.length} upcoming · ${completed.length} completed`}
    >
      {upcoming.length > 0 && (
        <div className="pd-deliveries-section">
          <div className="pd-deliveries-section-label">Upcoming</div>
          {upcoming.map(d => <DeliveryRow key={d.delivery_id} delivery={d} day={day} />)}
        </div>
      )}
      {completed.length > 0 && (
        <div className="pd-deliveries-section">
          <div className="pd-deliveries-section-label">Completed</div>
          {completed.map(d => <DeliveryRow key={d.delivery_id} delivery={d} day={day} />)}
        </div>
      )}
    </Card>
  );
}

function DeliveryRow({ delivery, day }) {
  const status = deliveryStatusToday(delivery, day);
  const arr = delivery.actual_arrival_day ?? delivery.eta_day;
  return (
    <div className={`pd-delivery-row pd-delivery-row--${status}`}>
      <div className="pd-delivery-head">
        <div className="pd-delivery-id-block">
          <span className="muted-mono">{delivery.delivery_id}</span>
          <DeliveryStatusBadge status={status} />
        </div>
        <div className="pd-delivery-eta">
          <span className="pd-delivery-eta-label">{status === "delivered" || status === "delivered_late" ? "Arrived" : "ETA"}</span>
          <span className="pd-delivery-eta-day">D{arr}</span>
          <span className="pd-delivery-eta-rel">{relativeDayLabel(day, arr)}</span>
        </div>
      </div>
      <div className="pd-delivery-route">
        <span className="muted-mono">{delivery.origin}</span>
        <span className="pd-delivery-arrow">→</span>
        <span className="muted-mono">{delivery.destination_post_id}</span>
        <span className="dot-sep">·</span>
        <span>{delivery.vehicle_class}{delivery.vehicle_count > 0 ? ` × ${delivery.vehicle_count}` : ""}</span>
      </div>
      {delivery.cargo && delivery.cargo.length > 0 && (
        <div className="pd-delivery-cargo">
          {delivery.cargo.map((c, i) => (
            <div key={i} className="pd-delivery-cargo-row">
              <span className="pd-delivery-cargo-name">{c.name}</span>
              <span className="pd-delivery-cargo-qty">{c.quantity.toLocaleString()} {c.unit}</span>
            </div>
          ))}
        </div>
      )}
      {delivery.delay_reason && (
        <div className="pd-delivery-meta-row">
          <span className="pd-delivery-meta-label">Delay:</span> {delivery.delay_reason}
        </div>
      )}
      {delivery.depends_on_alert && status !== "delivered" && (
        <div className="pd-delivery-meta-row pd-delivery-meta-row--warn">
          <span className="pd-delivery-meta-label">Depends on:</span> {delivery.depends_on_alert}
        </div>
      )}
      {delivery.notes && (
        <div className="pd-delivery-notes">{delivery.notes}</div>
      )}
    </div>
  );
}

function DeliveryStatusBadge({ status }) {
  const labels = {
    scheduled: "Scheduled",
    in_transit: "In transit",
    delivered: "Delivered",
    delivered_late: "Delivered (late)",
  };
  return <span className={`pd-delivery-badge pd-delivery-badge--${status}`}>{labels[status] ?? status}</span>;
}

function PostEventsCard({ events, day }) {
  if (events.length === 0) {
    return (
      <Card title="Events affecting this post" subtitle="None on record">
        <div className="pd-empty">
          No disruption events have been recorded affecting this post in the current scenario.
        </div>
      </Card>
    );
  }
  const past = events.filter(e => e.day <= day);
  const future = events.filter(e => e.day > day);
  return (
    <Card title="Events affecting this post" subtitle={`${past.length} past · ${future.length} upcoming`}>
      {past.length > 0 && (
        <div className="pd-events-section">
          <div className="pd-deliveries-section-label">Past</div>
          {past.map((e, i) => <EventBlock key={i} ev={e} day={day} />)}
        </div>
      )}
      {future.length > 0 && (
        <div className="pd-events-section">
          <div className="pd-deliveries-section-label">Upcoming</div>
          {future.map((e, i) => <EventBlock key={i} ev={e} day={day} />)}
        </div>
      )}
    </Card>
  );
}

function EventBlock({ ev, day }) {
  return (
    <div className="pd-event-block">
      <div className="pd-event-day">D{ev.day} <span className="pd-event-day-rel">({relativeDayLabel(day, ev.day)})</span></div>
      <div className="pd-event-body">
        <div className="pd-event-type">{ev.type.replace(/_/g, " ")}</div>
        <div className="pd-event-desc">{ev.description}</div>
        {ev.non_obvious_insight && <div className="pd-event-insight">Insight: {ev.non_obvious_insight}</div>}
      </div>
    </div>
  );
}

// ---------- Small atoms ----------

function Card({ title, subtitle, tone, children }) {
  return (
    <section className={`pd-card ${tone ? `pd-card--${tone}` : ""}`}>
      <div className="pd-card-head">
        <div className="pd-card-title">{title}</div>
        {subtitle && <div className="pd-card-subtitle">{subtitle}</div>}
      </div>
      <div className="pd-card-body">{children}</div>
    </section>
  );
}

function Stat({ label, value }) {
  return (
    <div className="pd-stat">
      <div className="pd-stat-label">{label}</div>
      <div className="pd-stat-value">{value}</div>
    </div>
  );
}

window.PostsDashboard = PostsDashboard;
