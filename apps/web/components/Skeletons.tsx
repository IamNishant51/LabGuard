"use client";

import React from "react";

export function SkeletonText({
  width = "100%",
  height = "14px",
  className = "",
}: {
  width?: string;
  height?: string;
  className?: string;
}) {
  return (
    <span
      className={`skeleton skeleton-text ${className}`}
      style={{ width, height }}
      aria-hidden="true"
    />
  );
}

export function SkeletonCards({ count = 4 }: { count?: number }) {
  return (
    <div className="summary-row skeleton-fade" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div className="summary-cell skeleton-card-cell" key={i}>
          <div className="skeleton skeleton-count" />
          <div className="skeleton skeleton-label" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonTable({
  columns = 5,
  rows = 5,
  colWidths = [],
}: {
  columns?: number;
  rows?: number;
  colWidths?: string[];
}) {
  return (
    <div className="table-wrap skeleton-fade" aria-hidden="true">
      <table className="grid">
        <thead>
          <tr>
            {Array.from({ length: columns }).map((_, i) => (
              <th key={i} style={{ width: colWidths[i] || "auto" }}>
                <div className="skeleton skeleton-header-cell" />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }).map((_, rIdx) => (
            <tr key={rIdx}>
              {Array.from({ length: columns }).map((_, cIdx) => (
                <td key={cIdx}>
                  <div
                    className="skeleton skeleton-cell"
                    style={{
                      width: cIdx === 0 ? "75%" : cIdx === columns - 1 ? "60px" : "85%",
                    }}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SkeletonDetail() {
  return (
    <div className="panel skeleton-fade" aria-hidden="true">
      <div className="skeleton skeleton-title mb" style={{ width: "240px", height: "20px" }} />
      <div className="detail-list">
        {Array.from({ length: 6 }).map((_, i) => (
          <React.Fragment key={i}>
            <dt>
              <div className="skeleton" style={{ width: "80px", height: "14px" }} />
            </dt>
            <dd>
              <div className="skeleton" style={{ width: "160px", height: "14px" }} />
            </dd>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

export function SkeletonChart() {
  return (
    <div className="skeleton-chart-box skeleton-fade" aria-hidden="true">
      <div className="skeleton-chart-header">
        <div className="skeleton" style={{ width: "140px", height: "16px" }} />
        <div className="skeleton" style={{ width: "100px", height: "14px" }} />
      </div>
      <div className="skeleton skeleton-chart-canvas" />
    </div>
  );
}
