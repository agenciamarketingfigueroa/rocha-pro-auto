export const prospectingStyles = `
.prospecting{--crm-accent:#a5080c;--crm-muted:#585858;--crm-border:#dedede;--crm-surface:#fff;--crm-tint:#f5f5f5}
.prospecting :is(input,select,textarea){width:100%;min-width:0;max-width:100%;min-height:44px;padding:8px 10px;border:1px solid #aaa;border-radius:8px;color:#171717;background:#fff;font:inherit;font-size:16px}
.prospecting textarea{min-height:90px;resize:vertical}
.prospecting :is(input,select,textarea):focus-visible{outline:2px solid var(--crm-accent);outline-offset:2px}
.prospecting :is(input[type=date],input[type=datetime-local]){-webkit-appearance:none;appearance:none;display:block}
.prospecting input[type=file]{min-width:0;overflow:hidden}
.prospecting input[type=checkbox]{width:20px;height:20px;min-height:20px;margin:0;accent-color:var(--crm-accent)}
.prospecting input::file-selector-button{font:inherit;margin-right:8px}
.crm-title{align-items:center}
.crm-title h1{margin-top:0}
.crm-header-actions,.crm-actions,.crm-toolbar,.crm-contact-links,.crm-dialog-tabs{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.crm-header-actions .button,.crm-primary{background:#b8060a;border-color:#b8060a;color:#fff}
.crm-header-actions .button:hover,.crm-primary:hover{background:#940609}
.crm-header-actions .secondary,.crm-header-actions .secondary:hover{background:#fff;border-color:#c9c9c9;color:#222}
.crm-link{display:inline-flex;align-items:center;min-height:44px;padding:4px 8px;background:none;color:var(--crm-accent);border:0;font:inherit;font-size:.875rem;font-weight:750;text-align:left}
.crm-link:hover{text-decoration:underline}
.crm-live:not(:empty),.crm-dialog-message:not(:empty){margin:16px 0;padding:10px 12px;background:#fff;border:1px solid var(--crm-border);border-left:3px solid #166534;border-radius:8px;color:#184b2e;font-size:.875rem;overflow-wrap:anywhere}
.crm-live[data-error]:not(:empty),.crm-dialog-message[data-error]:not(:empty){border-left-color:#a5080c;color:#8b1315}
.crm-live a,.crm-dialog-message a{margin-left:6px;text-decoration:underline;font-weight:700}
.crm-metrics{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:10px;margin:26px 0 20px}
.crm-metric{display:flex;flex-direction:column;justify-content:space-between;gap:9px;background:#fff;border:1px solid var(--crm-border);border-radius:10px;padding:12px;min-width:0;min-height:96px}
.crm-metric dt{color:var(--crm-muted);font-size:.8125rem;line-height:1.3;font-weight:650;overflow-wrap:anywhere}
.crm-metric dd{margin:0;font-size:clamp(1.3rem,2.8vw,1.8rem);font-weight:800;line-height:1.1;font-variant-numeric:tabular-nums}
.crm-metric:first-child{border-top:3px solid #b8060a;background:#151515;color:#fff;padding-top:10px}
.crm-metric:first-child dt{color:#e6e6e6}
.crm-panel{background:#fff;border:1px solid var(--crm-border);border-radius:12px;min-width:0;padding:18px}
.crm-section-header{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline;justify-content:space-between;margin-bottom:12px}
.crm-section-header h2{font-size:1.2rem}
.crm-meta,.crm-empty{color:var(--crm-muted);font-size:.875rem}
.crm-agenda{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.crm-agenda-group{min-width:0;border-top:2px solid #ddd;padding-top:9px}
.crm-agenda-group:first-child{border-color:#b8060a}
.crm-agenda-group h3{font-size:.875rem;display:flex;align-items:center;gap:8px;padding-bottom:4px}
.crm-items,.crm-timeline,.crm-list{list-style:none;padding:0;margin:0}
.crm-items li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;border-bottom:1px solid #ededed;padding:4px 0}
.crm-items li:last-child{border-bottom:0}
.crm-agenda-lead{background:none;padding:5px 0;border:0;color:#171717;text-align:left;min-height:44px}
.crm-agenda-lead:hover strong{text-decoration:underline}
.crm-agenda-lead strong,.crm-agenda-lead span{display:block;overflow-wrap:anywhere}
.crm-agenda-lead span{font-size:.8125rem;color:var(--crm-muted)}
.crm-funnel{margin-top:24px}
.crm-funnel-header{margin-bottom:12px}
.crm-section-header .button,.crm-header-actions .button{white-space:nowrap}
.crm-toolbar{justify-content:space-between;margin-bottom:10px;gap:12px}
.crm-search{min-width:0;flex:1 1 250px;max-width:430px}
.crm-toggle{display:flex;border:1px solid #c9c9c9;border-radius:10px;background:#fff;padding:3px}
.crm-toggle button{min-height:42px;border:0;border-radius:7px;background:#fff;color:#353535;padding:6px 12px;font-weight:700;font-size:.875rem}
.crm-toggle button[aria-pressed=true]{background:#171717;color:#fff}
.crm-filters{background:#fff;border:1px solid var(--crm-border);border-radius:10px;padding:0 12px;margin-bottom:12px}
.crm-filters summary{width:max-content;max-width:100%;padding:10px 4px;min-height:44px;cursor:pointer;font-size:.875rem;font-weight:750}
.crm-filter-grid,.crm-form-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.crm-filter-grid{padding:2px 4px 12px}
.crm-field{display:flex;flex-direction:column;gap:4px;font-size:.8125rem;font-weight:700;min-width:0}
.crm-field :is(input,select,textarea){font-weight:400}
.crm-filter-grid>.crm-actions{align-items:end;justify-content:flex-end}
.crm-results-toolbar{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px}
.crm-count{color:var(--crm-muted);font-size:.875rem}
.crm-board{display:grid;grid-auto-columns:minmax(236px,1fr);grid-auto-flow:column;gap:12px;overflow:auto;padding:4px 2px 12px;scroll-snap-type:x proximity;scroll-padding-inline:2px}
.crm-lane{background:#e9e9e9;border:1px solid #ddd;border-radius:10px;padding:10px;scroll-snap-align:start;min-width:0;min-height:168px}
.crm-lane[data-drag-over]{outline:2px dashed var(--crm-accent);outline-offset:-4px;background:#f7e6e6}
.crm-lane h3{display:flex;align-items:start;justify-content:space-between;gap:6px;min-height:36px;padding:2px 2px 8px;font-size:.8125rem}
.crm-stage-count,.crm-priority{padding:2px 7px;border-radius:5px;font-size:.75rem;font-weight:750;line-height:1.4;white-space:nowrap}
.crm-stage-count{background:#d9d9d9;color:#333}
.crm-priority{background:#efefef;color:#444}
.crm-priority[data-priority=P1]{color:#8c171b;background:#fce7e7}
.crm-priority[data-priority=P2]{color:#754200;background:#f7ebcd}
.crm-priority[data-priority=P3]{color:#325569;background:#e5eff4}
.crm-card{background:#fff;border:1px solid #d8d8d8;border-radius:8px;margin-bottom:8px;padding:8px 10px}
.crm-card:last-child{margin-bottom:0}
.crm-card-main{display:flex;width:100%;gap:8px;align-items:baseline;justify-content:space-between;background:none;text-align:left;color:#171717;border:0;min-height:44px;padding:4px 0;font-weight:800;overflow-wrap:anywhere}
.crm-card-main:hover span:first-child{text-decoration:underline}
.crm-card-meta{display:grid;gap:3px;color:var(--crm-muted);font-size:.8125rem;overflow-wrap:anywhere}
.crm-card-meta span:last-child{font-weight:650;color:#303030}
.crm-card-meta [data-overdue]{color:#a5080c!important}
.crm-lane-empty{font-size:.8125rem;color:#585858;padding:8px 2px}
.crm-list{background:#fff;border:1px solid var(--crm-border);border-radius:10px}
.crm-list>li{display:grid;grid-template-columns:minmax(150px,1.45fr) minmax(125px,1fr) minmax(105px,.9fr) minmax(100px,.8fr) auto;gap:10px;align-items:center;padding:5px 12px;border-bottom:1px solid #e9e9e9;min-width:0;font-size:.875rem;overflow-wrap:anywhere}
.crm-list>li:first-child{background:#fafafa;border-radius:10px 10px 0 0;font-size:.8125rem;color:var(--crm-muted);font-weight:750;padding-block:10px}
.crm-list>li:last-child{border-bottom:0}
.crm-list .crm-card-main{justify-content:flex-start}
.crm-list [data-contact]{justify-self:end}
.crm-list-detail{display:block;font-size:.8125rem;color:var(--crm-muted);margin-bottom:4px}
.crm-mobile-label{display:none}
.crm-dialog{margin:auto;border:0;border-radius:16px;width:min(760px,calc(100% - 32px));max-width:none;max-height:calc(100% - 36px);padding:0;background:#fff;color:#171717;overflow:auto;box-shadow:0 15px 65px #0003}
.crm-dialog::backdrop{background:#08080880}
.crm-dialog-header{padding:16px 20px 12px;background:#fff;border-bottom:1px solid var(--crm-border);position:sticky;top:0;z-index:1}
.crm-dialog-heading{display:flex;align-items:center;justify-content:space-between;gap:12px}
.crm-dialog-heading h2{font-size:1.35rem;overflow-wrap:anywhere}
.crm-dialog-heading button{flex:none}
.crm-dialog-tabs{gap:4px;margin:6px -4px 0}
.crm-dialog-tabs .crm-link[aria-pressed=true]{color:#171717;background:#eee;border-radius:7px}
.crm-dialog-body{padding:0 20px 20px}
.crm-dialog-content{margin-top:16px}
.crm-dialog-content h3{margin:16px 0 8px}
.crm-dialog-content h3:first-child{margin-top:0}
.crm-contact-links{margin-bottom:12px}
.crm-detail{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 14px;margin:0}
.crm-detail>div{border-top:1px solid #e9e9e9;padding:9px 0}
.crm-detail dt{font-size:.8125rem;color:var(--crm-muted);font-weight:700}
.crm-detail dd{margin:3px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}
.crm-detail dd a{color:var(--crm-accent);text-decoration:underline}
.crm-form-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.crm-span{grid-column:1/-1}
.crm-check{display:flex;align-items:center;gap:8px;min-height:44px;font-size:.875rem;font-weight:650}
.crm-form-actions{margin-top:14px}
.crm-timeline>li{padding:0 0 12px 12px;border-left:2px solid #e1e1e1;margin-top:4px;overflow-wrap:anywhere}
.crm-timeline p{white-space:pre-wrap}
.crm-timeline small{display:block;color:var(--crm-muted);margin-bottom:3px}
.crm-timeline-changes{margin:6px 0;padding-left:20px;font-size:.875rem}
.crm-preview{margin:12px 0;padding:12px;background:#f6f6f6;border-radius:8px;font-size:.875rem}
.crm-preview dl{display:grid;grid-template-columns:max-content auto;gap:4px 16px;margin:8px 0}
.crm-preview dd{margin:0;font-weight:750}
@media(max-width:1100px){.crm-metrics{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media(max-width:820px){.crm-filter-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.crm-board{grid-auto-columns:minmax(220px,36%)}}
@media(max-width:685px){
  .crm-title{gap:12px}.crm-header-actions{width:100%}
  .crm-header-actions .button{flex:1;padding-inline:10px}
  .crm-agenda{grid-template-columns:minmax(0,1fr);gap:8px}
  .crm-metrics{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:18px}
  .crm-metric{min-height:72px;gap:5px;padding:9px 10px}
  .crm-metric:first-child{padding-top:7px}
  .crm-panel{padding:13px}
  .crm-toolbar{gap:8px}
  .crm-search{max-width:none}
  .crm-board{grid-auto-columns:minmax(214px,78%)}
  .crm-list>li{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 10px;padding:8px 10px}
  .crm-list>li:first-child{display:none}
  .crm-list-company{grid-column:1/-1}
  .crm-mobile-label{display:block;color:var(--crm-muted);font-size:.75rem;font-weight:700}
  .crm-dialog{width:100%;max-height:100%;height:100%;margin:0;border-radius:0}
  .crm-dialog-header{padding:10px 12px}
  .crm-dialog-body{padding:0 12px 16px}
}
@media(max-width:420px){.crm-form-grid{grid-template-columns:minmax(0,1fr)}.crm-detail{column-gap:10px}.crm-dialog-tabs .crm-link{padding-inline:6px}}
`;
