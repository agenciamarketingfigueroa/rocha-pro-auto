export const fleetStyles = `
.fleet-active .period-info, .fleet-active .ticker, .fleet-active #update, .fleet-active #status:not(.demo), .fleet-active .dispatch-indicator { display: none; }
@media (min-width:701px) { body.fleet-active { grid-template-rows: auto minmax(0,1fr) auto; } }
.fleet-view {
  --fleet-gap: clamp(10px, .85vw, 20px);
  --fleet-muted: #b5b7bf;
  flex: 1; min-height: 0; min-width: 0; display: flex; flex-direction: column;
  gap: var(--fleet-gap); color: #f6f6f7; font-variant-numeric: tabular-nums;
}
.fleet-filters { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px 16px; }
.fleet-filter { min-width: 0; display: flex; align-items: center; gap: 9px; font-size: clamp(12px,.75vw,16px); }
.fleet-filter span { color: var(--fleet-muted); font-weight: 600; }
.fleet-filter select {
  max-width: 100%; min-width: 110px; padding: 7px 28px 7px 11px; border-radius: 9px;
  border: 1px solid #44464d; background-color: #191a1e; color: #fff; font: inherit;
}
.fleet-filter:first-child select { min-width: min(215px,100%); font-weight: 650; }
.fleet-filter select:focus-visible, .fleet-table-wrap:focus-visible, .fleet-provenance a:focus-visible {
  outline: 2px solid #ff8288; outline-offset: 2px;
}
.fleet-kpis {
  display: grid; grid-template-columns: 1.35fr repeat(3,minmax(0,1fr)); gap: var(--fleet-gap);
  flex-shrink: 0; margin: 0;
}
.fleet-kpi { padding: clamp(11px,1.2vh,22px) clamp(14px,1.15vw,26px); }
.fleet-kpi:first-child { background: linear-gradient(120deg,#8c101c,#b61e2b); border-color: #c12a37; }
.fleet-kpi dt { color: #c5c7cd; font-size: clamp(12px,.80vw,17px); font-weight: 600; }
.fleet-kpi:first-child dt { color: #ffe7e7; }
.fleet-kpi dd { font-size: clamp(24px,1.9vw,48px); font-weight: 700; letter-spacing: -.045em; line-height: 1.12; margin: 4px 0 0; }
.fleet-panels { display: grid; min-width: 0; min-height: 0; flex: 1; gap: var(--fleet-gap); }
.fleet-general-panels { grid-template-columns: minmax(0,1.06fr) minmax(0,.67fr) minmax(0,1.12fr) minmax(0,1.15fr); }
.fleet-detail-panels { grid-template-columns: minmax(0,.75fr) minmax(0,1.2fr) minmax(0,1.08fr); }
.fleet-panel {
  min-height: 0; display: flex; flex-direction: column;
  padding: clamp(13px,1vw,24px); border-radius: 16px; gap: 4px;
}
.fleet-panel h2 { margin: 0; font-size: clamp(16px,1.05vw,25px); line-height: 1.15; letter-spacing: -.025em; }
.fleet-caption, .fleet-no-rows, .fleet-map-legend, .fleet-coverage, .fleet-provenance {
  margin: 0; font-size: clamp(12px,.73vw,16px); line-height: 1.35; color: var(--fleet-muted);
}
.fleet-no-rows { margin-top: 12px; }
.fleet-map { min-height: 0; display: flex; flex: 1; justify-content: center; }
.fleet-map svg { width: 100%; height: 100%; max-height: 560px; align-self: center; }
.fleet-map path { stroke: #16171b; stroke-width: 1; vector-effect: non-scaling-stroke; cursor: pointer; }
.fleet-map path:hover { stroke: #fff; stroke-width: 2; }
.fleet-map-legend { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
.fleet-map-legend span { display: flex; align-items: center; gap: 6px; }
.fleet-scale i { width: clamp(20px,2.6vw,65px); height: 8px; border-radius: 4px; background: linear-gradient(90deg,hsl(356 76% 27%),hsl(356 76% 63%)); }
.fleet-missing i { width: 11px; height: 11px; border-radius: 3px; background: #3d4047; border: 1px solid #797b83; }
.fleet-side { min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: var(--fleet-gap); }
.fleet-side .fleet-panel { flex: 1; }
.fleet-table-wrap { overflow: auto; margin-top: 8px; min-height: 0; scrollbar-width: thin; scrollbar-color: #565960 #191a1e; }
.fleet-table { width: 100%; border-spacing: 0; font-size: clamp(12px,.89vw,21px); line-height: 1.17; }
.fleet-table thead { position: sticky; top: 0; z-index: 1; background: #191a1e; }
.fleet-table th, .fleet-table td { padding: clamp(4px,.51vh,9px) 0; text-align: left; border-bottom: 1px solid #35363c; }
.fleet-table th { font-weight: 550; }
.fleet-table thead th { color: #b6b8c0; font-size: .88em; font-weight: 600; padding-top: 2px; }
.fleet-table th[scope=row] { overflow-wrap: anywhere; }
.fleet-table td, .fleet-table .fleet-numeric { padding-left: clamp(5px,.53vw,13px); text-align: right; white-space: nowrap; }
.fleet-table td { font-weight: 650; }
.fleet-table td:last-child { color: #d7d8df; }
.fleet-table tr:last-child > * { border-bottom-color: transparent; }
.fleet-table thead tr:last-child > * { border-bottom-color: #494b52; }
.fleet-place { display: flex; align-items: baseline; gap: 6px; }
.fleet-position { min-width: 1.4em; font-size: .75em; font-weight: 700; color: #ee777e; }
.fleet-table small { display: block; font-size: .86em; font-weight: 450; line-height: 1.24; margin-top: 2px; }
.fleet-table small.fleet-app { color: #f2ad87; }
.fleet-foot { display: flex; flex-direction: column; gap: 4px; }
.fleet-provenance { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 16px; }
.fleet-provenance b, .fleet-provenance a { color: #d6d8df; font-weight: 600; }
.fleet-warning { color: #ffc193; font-weight: 650; }
.fleet-pending {
  flex: 1; padding: clamp(20px,3vw,60px); display: flex; flex-direction: column; align-items: flex-start;
  justify-content: center; gap: 12px;
}
.fleet-pending h2 { font-size: clamp(25px,2.35vw,55px); letter-spacing: -.04em; margin: 0; }
.fleet-pending p, .fleet-notice { margin: 0; color: #d3d4d9; font-size: clamp(14px,.95vw,21px); }
.fleet-pending-mark { width: 38px; height: 5px; border-radius: 3px; background: #e63d49; }
@media (max-height:850px) and (min-width:701px) {
  .fleet-view { --fleet-gap: 9px; }
  .fleet-panel, .fleet-kpi { padding: 10px 12px; }
  .fleet-kpi { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1px 10px; }
  .fleet-kpi dd { margin: 0; font-size: clamp(23px,1.8vw,38px); }
  .fleet-table-wrap { margin-top: 3px; }
  .fleet-table th, .fleet-table td { padding-block: 1px; }
}
@media (min-width:701px) and (max-width:1190px) {
  .fleet-panels { overflow-y: auto; }
  .fleet-general-panels { grid-template-columns: repeat(2,minmax(0,1fr)); grid-auto-rows: minmax(315px,auto); }
  .fleet-detail-panels { grid-template-columns: minmax(0,.8fr) minmax(0,1.2fr); grid-auto-rows: minmax(310px,auto); }
  .fleet-side { grid-column: 1 / -1; }
  .fleet-filter { flex-direction: column; align-items: stretch; gap: 2px; }
}
@media (max-width:700px) {
  .fleet-view { --fleet-gap: 12px; }
  .fleet-filters { align-items: stretch; gap: 8px 10px; }
  .fleet-filter { display: flex; flex: 1 1 120px; flex-direction: column; align-items: stretch; gap: 5px; font-size: 13px; }
  .fleet-filter:first-child { flex-basis: 100%; }
  .fleet-filter select { min-width: 0; width: 100%; min-height: 44px; font-size: 16px; }
  .fleet-kpis { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .fleet-kpi { padding: 14px; }
  .fleet-kpi dd { font-size: 25px; }
  .fleet-panels { display: flex; flex-direction: column; order: 1; }
  .fleet-panel { padding: 16px; }
  .fleet-panel h2 { font-size: 19px; }
  .fleet-map svg { height: 290px; }
  .fleet-table-wrap { overflow: visible; }
  .fleet-table { font-size: 14px; }
  .fleet-table th, .fleet-table td { padding-block: 7px; }
  .fleet-provenance { gap: 3px 11px; }
  .fleet-pending { min-height: 230px; }
}
`;
