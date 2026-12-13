"use client";

import { useState } from "react";
import { BarChart3 } from "lucide-react";
import { formatMemberName, formatMoney } from "@/lib/constants";
import type { AnalyticsSummary, GroupDetail, UserProfile } from "@/lib/types";

interface AnalyticsPanelProps {
  group: GroupDetail;
  currentUser: UserProfile | null;
  analytics: AnalyticsSummary;
}

export function AnalyticsPanel({ group, currentUser, analytics }: AnalyticsPanelProps) {
  const [hoveredCat, setHoveredCat] = useState<string | null>(null);
  const memberById = new Map(group.members.map((m) => [m.id, m]));

  if (analytics.expenseCount === 0) {
    return (
      <section className="surface">
        <div className="empty-state">
          <BarChart3 size={34} />
          <h3>尚無統計資料</h3>
        </div>
      </section>
    );
  }

  // Donut chart geometry
  const radius = 72;
  const circumference = 2 * Math.PI * radius;
  const donutSegments = analytics.byCategory.reduce<
    Array<(typeof analytics.byCategory)[number] & { dashLen: number; dashOffset: number; endPct: number }>
  >((acc, cat) => {
    const startPct = acc.length > 0 ? acc[acc.length - 1].endPct : 0;
    const dashLen = (cat.percentage / 100) * circumference;
    const dashOffset = -(startPct / 100) * circumference;
    acc.push({ ...cat, dashLen, dashOffset, endPct: startPct + cat.percentage });
    return acc;
  }, []);

  const activeCategory = hoveredCat
    ? analytics.byCategory.find((c) => c.category === hoveredCat)
    : null;

  const maxTimeline = Math.max(1, ...analytics.byTimeline.map((t) => t.totalBase));
  const maxMemberVal = Math.max(
    1,
    ...analytics.memberComparison.flatMap((m) => [m.paidBase, m.consumedBase])
  );

  return (
    <div className="analytics-grid">
      {/* Category Donut Chart */}
      <section className="surface">
        <div className="surface-header">
          <h2 className="surface-title">分類佔比</h2>
          <span className="pill num">{analytics.byCategory.length} 項</span>
        </div>
        <div className="surface-body">
          <div className="donut-layout">
            <div className="donut-svg-wrap">
              <svg viewBox="0 0 196 196" width="196" height="196" aria-label="消費分類圓餅圖">
                <circle
                  cx="98"
                  cy="98"
                  r={radius}
                  fill="none"
                  stroke="var(--bg-subtle)"
                  strokeWidth="22"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.category}
                    cx="98"
                    cy="98"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={hoveredCat === seg.category ? 26 : 22}
                    strokeDasharray={`${Math.max(0, seg.dashLen - 1.5)} ${circumference}`}
                    strokeDashoffset={seg.dashOffset}
                    transform="rotate(-90 98 98)"
                    style={{ transition: "stroke-width 150ms ease, opacity 150ms ease", cursor: "pointer" }}
                    opacity={hoveredCat && hoveredCat !== seg.category ? 0.45 : 1}
                    onMouseEnter={() => setHoveredCat(seg.category)}
                    onMouseLeave={() => setHoveredCat(null)}
                  />
                ))}
              </svg>
              <div className="donut-center">
                <span className="donut-center-label">
                  {activeCategory ? activeCategory.label : "總消費"}
                </span>
                <span className="donut-center-value num">
                  {formatMoney(
                    activeCategory ? activeCategory.totalBase : analytics.totalSpentBase,
                    group.baseCurrency
                  )}
                </span>
                {activeCategory && (
                  <span className="donut-center-label num">{activeCategory.percentage}%</span>
                )}
              </div>
            </div>

            <div className="legend-list">
              {analytics.byCategory.map((cat) => (
                <div
                  key={cat.category}
                  className="legend-item"
                  onMouseEnter={() => setHoveredCat(cat.category)}
                  onMouseLeave={() => setHoveredCat(null)}
                  style={{ cursor: "pointer" }}
                >
                  <div className="legend-top">
                    <span className="legend-name">
                      <span
                        className="category-dot"
                        style={{ background: cat.color, marginTop: 0 }}
                      />
                      {cat.label}
                      <span style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                        ({cat.count})
                      </span>
                    </span>
                    <span className="num" style={{ fontWeight: 600 }}>
                      {formatMoney(cat.totalBase, group.baseCurrency)}{" "}
                      <span style={{ color: "var(--ink-muted)", fontWeight: 400 }}>
                        {cat.percentage}%
                      </span>
                    </span>
                  </div>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{ width: `${cat.percentage}%`, background: cat.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Member Paid vs Consumed */}
      <section className="surface">
        <div className="surface-header">
          <h2 className="surface-title">代墊 vs 消費</h2>
        </div>
        <div className="surface-body">
          <div className="member-comp-list">
            {analytics.memberComparison.map((m) => {
              const member = memberById.get(m.memberId);
              const label = member ? formatMemberName(member, currentUser) : m.memberName;
              return (
              <div key={m.memberId}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 13.5 }}>
                  <span className="avatar avatar-sm" style={{ background: m.avatarColor, overflow: "hidden" }}>
                    {member?.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={member.avatarUrl}
                        alt={label}
                        style={{ width: "100%", height: "100%", objectFit: "cover" }}
                      />
                    ) : (
                      label.slice(0, 1)
                    )}
                  </span>
                  <span>{label}</span>
                </div>
                <div className="member-comp-bars">
                  <div className="comp-bar-row">
                    <span style={{ color: "var(--ink-muted)" }}>代墊</span>
                    <div className="bar-track">
                      <div
                        className="bar-fill"
                        style={{
                          width: `${(m.paidBase / maxMemberVal) * 100}%`,
                          background: "var(--brand)",
                        }}
                      />
                    </div>
                    <span className="num" style={{ textAlign: "right" }}>
                      {formatMoney(m.paidBase, group.baseCurrency)}
                    </span>
                  </div>
                  <div className="comp-bar-row">
                    <span style={{ color: "var(--ink-muted)" }}>消費</span>
                    <div className="bar-track">
                      <div
                        className="bar-fill"
                        style={{
                          width: `${(m.consumedBase / maxMemberVal) * 100}%`,
                          background: "#C86A3B",
                        }}
                      />
                    </div>
                    <span className="num" style={{ textAlign: "right" }}>
                      {formatMoney(m.consumedBase, group.baseCurrency)}
                    </span>
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Spending Timeline */}
      <section className="surface">
        <div className="surface-header">
          <h2 className="surface-title">
            {group.mode === "living" ? "每月支出" : "每日支出"}
          </h2>
        </div>
        <div className="surface-body">
          <div className="timeline-bars">
            {analytics.byTimeline.map((t) => {
              const heightPct = Math.max(8, Math.round((t.totalBase / maxTimeline) * 100));
              return (
                <div key={t.period} className="timeline-col" title={`${t.period}: ${formatMoney(t.totalBase, group.baseCurrency)} (${t.count} 筆)`}>
                  <span className="timeline-val num">
                    {formatMoney(t.totalBase, group.baseCurrency)}
                  </span>
                  <div className="timeline-bar" style={{ height: `${heightPct}%` }} />
                  <span className="timeline-lbl num">
                    {group.mode === "living" ? t.period : t.period.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Multi-currency Breakdown */}
      <section className="surface">
        <div className="surface-header">
          <h2 className="surface-title">幣別統計</h2>
        </div>
        <div className="surface-body">
          <div className="legend-list">
            {analytics.byCurrency.map((cur) => {
              const pct =
                analytics.totalSpentBase > 0
                  ? Math.round((cur.totalBase / analytics.totalSpentBase) * 100)
                  : 0;
              return (
                <div key={cur.currency} className="legend-item">
                  <div className="legend-top">
                    <span className="legend-name">
                      <span className="pill pill-amber">{cur.currency}</span>
                      <span className="num" style={{ fontWeight: 600 }}>
                        {formatMoney(cur.totalOriginal, cur.currency)}
                      </span>
                      <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                        ({cur.count} 筆)
                      </span>
                    </span>
                    <span className="num" style={{ color: "var(--ink-secondary)" }}>
                      ≈ {formatMoney(cur.totalBase, group.baseCurrency)} ({pct}%)
                    </span>
                  </div>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{ width: `${pct}%`, background: "var(--amber)" }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
