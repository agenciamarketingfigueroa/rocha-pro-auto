export const dispatchStyles = `
:root {
  color-scheme:light; --page:#f1f1ee; --paper:#fff; --ink:#1b1d20; --muted:#5f6267;
  --line:#dedfdb; --soft:#e9eae6; --brand:#e10606; --side:#16181b; --side-muted:#acafb3;
  --zero:#b41019; --critical:#b82d35; --low:#805b02; --ok:#12734c; --unknown:#62666e;
  --z-tint:#fbe8e9; --c-tint:#fceced; --l-tint:#f9efd3; --o-tint:#e2f3e9; --u-tint:#e9e9eb;
  --pad:clamp(18px,2.2vw,44px); --rail:clamp(218px,17vw,330px);
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;
  font-variant-numeric:tabular-nums; -webkit-font-smoothing:antialiased;
}
* {box-sizing:border-box}
[hidden] {display:none!important}
body {margin:0;height:100vh;height:100dvh;display:flex;flex-direction:column;background:var(--page);color:var(--ink)}
body[data-tv="true"] {
  color-scheme:dark; --page:#111316; --paper:#1a1d21; --ink:#f4f3f1; --muted:#b0b2b6;
  --line:#32363a; --soft:#24272b; --zero:#ff747b; --critical:#ff9599;
  --low:#ffd368; --ok:#71e2a6; --unknown:#c2c3ca;
  --z-tint:#42252b; --c-tint:#38272c; --l-tint:#393121; --o-tint:#20362d; --u-tint:#303238;
}
button,input,select {font:inherit}
button,a,select {touch-action:manipulation}
button,select {cursor:pointer}
a {color:inherit;text-decoration:none}
button {color:inherit;background:none;border:0;padding:0}
button:disabled {cursor:default;opacity:.43}
:focus-visible {outline:3px solid #ed4554;outline-offset:3px;z-index:1}
.sr {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.symbols {position:absolute;width:0;height:0;overflow:hidden}
.icon {width:1.15em;height:1.15em;flex:none;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}
.topbar {display:flex;align-items:center;gap:22px;flex:none;min-height:64px;padding:8px var(--pad);background:#101113;color:#f6f6f5;border-bottom:1px solid #313235}
.brand {display:inline-flex;align-items:center}
.brand img {display:block;width:clamp(135px,9.5vw,200px);height:auto}
.crumb {display:flex;align-items:center;gap:12px;font-size:13px;color:#b9babd}
.crumb::before {content:"";width:1px;height:21px;background:#45464a}
.crumb:hover {color:white}
.tools {margin-left:auto;display:flex;align-items:center;gap:10px}
.pill {display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:8px;padding:9px 14px;font-weight:680;font-size:13px;white-space:nowrap}
.primary {background:var(--brand);color:white;border:1px solid #e92229}
.primary:hover {background:#c80810}
.secondary {color:#e3e3e5;border:1px solid #414247}
.secondary:hover {background:#2a2c30}
.feed-status {display:inline-flex;align-items:center;gap:8px;margin-right:12px;font-size:12px;color:#c1c3c6}
.feed-status::before {content:"";width:7px;height:7px;border-radius:50%;background:#93969a}
.feed-status.live::before {background:#6ee0a4;box-shadow:0 0 0 3px #68dba21b}
.feed-status.warning {color:#ffd58a}
.feed-status.warning::before {background:#ffd58a}
.workspace {flex:1;min-height:0;display:grid;grid-template-columns:var(--rail) minmax(0,1fr)}
.rail {display:flex;flex-direction:column;min-width:0;min-height:0;gap:24px;padding:26px clamp(14px,1.45vw,32px) 20px;background:var(--side);color:#f4f3f1;border-right:1px solid #34363a}
.priority {position:relative;isolation:isolate;overflow:hidden;flex:none;display:flex;flex-direction:column;align-items:flex-start;width:100%;min-height:157px;padding:17px 18px 19px;text-align:left;color:#fff;border-radius:14px;background:linear-gradient(115deg,#d41824,#a50913)}
.priority::before {content:"";position:absolute;inset:0 0 0 35%;z-index:-1;background:linear-gradient(113deg,transparent 0 31%,#fff1 31% 40%,transparent 40% 49%,#fff1 49% 58%,transparent 58% 67%,#fff1 67% 76%,transparent 76%)}
.priority[aria-pressed="true"] {box-shadow:inset 0 0 0 2px #fff}
button.priority:hover {background:linear-gradient(115deg,#eb1b28,#b8101b)}
.priority[data-clear="true"] {background:#34363b}
.priority-label {display:flex;align-items:center;gap:8px;font-size:14px;font-weight:720;letter-spacing:-.015em}
.priority-label .icon {width:17px;height:17px}
.priority-number {font-size:clamp(62px,4.65vw,104px);font-weight:740;letter-spacing:-.075em;line-height:.98;margin-top:clamp(13px,1.6vh,24px)}
.priority-note {font-size:14px;margin-top:4px;color:#fff;font-weight:530}
.priority .filter-arrow {position:absolute;right:15px;top:16px;width:14px;opacity:.85}
.overview {min-width:0}
.total {display:flex;align-items:baseline;justify-content:space-between;gap:8px;width:100%;padding:0 2px;text-align:left}
.total-label {font-size:13px;font-weight:650;color:#e8e8e7}
.total strong {font-size:23px;font-weight:690;letter-spacing:-.045em}
button.total:hover .total-label {text-decoration:underline}
.distribution {height:6px;border-radius:5px;overflow:hidden;display:flex;gap:2px;margin:11px 0 16px;background:#2e3034}
.distribution i {flex:0 0 0;min-width:3px;background:var(--dot)}
.rail [data-group="zero"],.rail [data-mark="zero"] {--dot:#f34450}
.rail [data-group="critical"],.rail [data-mark="critical"] {--dot:#ff7682}
.rail [data-group="two"],.rail [data-mark="two"] {--dot:#ff9da2}
.rail [data-group="low"],.rail [data-mark="low"] {--dot:#f2c556}
.rail [data-group="ok"],.rail [data-mark="ok"] {--dot:#66cd99}
.rail [data-group="unknown"],.rail [data-mark="unknown"] {--dot:#aaaeb7}
.states {display:grid;gap:3px}
.state {display:grid;grid-template-columns:8px 1fr auto;align-items:center;gap:10px;padding:10px 4px;border-radius:6px;text-align:left}
.state::before {content:"";width:7px;height:7px;border-radius:50%;background:var(--dot)}
.state-name {font-size:13px;font-weight:610}
.state-limit {display:block;font-size:11px;font-weight:450;color:var(--side-muted);margin-top:3px}
.state strong {font-size:18px;letter-spacing:-.045em}
button.state:hover,button.state[aria-pressed="true"] {background:#303236}
button.state[aria-pressed="true"] {box-shadow:inset 2px 0 var(--dot);padding-left:9px}
.source {display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin-top:auto;padding-top:18px;border-top:1px solid #37393d;color:var(--side-muted);font-size:11px;line-height:1.4}
.source-label {font-weight:650;color:#dddfe1}
#update {flex-basis:100%;font-size:13px;font-weight:620;color:#eee}
.source small {font-size:11px}
.icon-button {display:inline-grid;place-items:center;width:34px;height:34px;border:1px solid var(--line);border-radius:7px;background:var(--paper);font-size:16px}
.icon-button:hover:not(:disabled) {background:var(--soft)}
#refresh {width:26px;height:26px;margin-left:auto;background:transparent;border:1px solid #494b4f;color:#eee;font-size:13px}
#refresh:hover:not(:disabled) {background:#393b3f}
main {min-width:0;min-height:0;display:flex;flex-direction:column;padding:0 var(--pad)}
.board-heading {display:flex;align-items:center;justify-content:space-between;gap:16px;padding:clamp(16px,2.1vh,34px) 0}
h1 {margin:0;font:730 clamp(30px,2.5vw,62px)/1.05 Montserrat,-apple-system,"Segoe UI",sans-serif;letter-spacing:-.055em}
.order {display:flex;align-items:center;gap:6px;color:var(--muted);font-size:12px;font-weight:540;margin-top:7px}
.order .icon {width:14px;height:14px}
.search {display:flex;align-items:center;gap:8px;padding:0 12px;height:37px;width:min(210px,34%);border:1px solid var(--line);border-radius:9px;background:var(--paper);color:var(--muted)}
.search input {width:100%;min-width:0;padding:0;border:0;outline:none;background:transparent;color:var(--ink);font-size:13px}
.search:focus-within {outline:2px solid var(--brand);outline-offset:1px}
.clock {text-align:right}
.clock time {display:block;font-size:clamp(20px,1.6vw,40px);line-height:1;font-weight:620;letter-spacing:-.05em}
.clock small {font-size:11px;color:var(--muted)}
#board {
  --columns:1;--row-height:30px;--head-height:34px;--block-gap:9px;
  display:grid;flex:1;min-height:0;grid-template-columns:repeat(var(--columns),minmax(0,1fr));
  gap:var(--block-gap) clamp(12px,1.05vw,26px);align-content:start;align-items:start;
}
.stock-column {display:grid;gap:var(--block-gap);min-width:0}
.band {border-radius:11px;overflow:hidden;background:var(--paper);box-shadow:inset 0 0 0 1px var(--line)}
.zero {--signal:var(--zero);--wash:var(--z-tint)}
.critical,.two {--signal:var(--critical);--wash:var(--c-tint)}
.low {--signal:var(--low);--wash:var(--l-tint)}
.ok {--signal:var(--ok);--wash:var(--o-tint)}
.unknown {--signal:var(--unknown);--wash:var(--u-tint)}
.band-head {display:flex;align-items:center;gap:9px;height:var(--head-height);padding:0 clamp(11px,1.05vw,25px);background:var(--wash);color:var(--signal)}
.band-head::before {content:"";width:7px;height:7px;border:2px solid currentColor;border-radius:2px;transform:rotate(45deg);flex:none}
.zero .band-head::before {background:currentColor}
.band-head h2 {margin:0;font-size:clamp(14px,1.02vw,23px);font-weight:740;letter-spacing:-.025em}
.band-head small {margin-left:auto;font-size:clamp(10px,.75vw,16px);font-weight:600;white-space:nowrap}
.band table {width:100%;border-spacing:0;table-layout:fixed}
.band col:last-child {width:32%}
.stock-row th,.stock-row td {height:var(--row-height);padding:0 clamp(12px,1.05vw,25px);line-height:1;vertical-align:middle}
.stock-row + .stock-row > * {border-top:1px solid var(--line)}
.kit-code {text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:clamp(16px,1.85vh,37px);font-weight:650;letter-spacing:-.025em}
.code-prefix {display:inline-block;margin-right:.36em;color:var(--muted);font-size:.68em;letter-spacing:.075em;font-weight:620}
.balance {text-align:right;color:var(--signal)}
.qty {display:inline-grid;place-items:center;min-width:2.1em;min-height:1.25em;padding:0 .3em;border-radius:5px;font-size:clamp(17px,1.95vh,39px);font-weight:720;letter-spacing:-.035em}
.zero .qty {background:var(--wash)}
.urgent-band {grid-column:1/-1;background:#fff5f4;box-shadow:inset 0 0 0 1px #ecc7c9}
body[data-tv="true"] .urgent-band {background:#251c20;box-shadow:inset 0 0 0 1px #563036}
.urgent-band .band-head {background:transparent}
.urgent-band .section-body {display:grid;grid-template-columns:repeat(var(--columns),minmax(0,1fr));column-gap:clamp(10px,1vw,26px);padding:0 clamp(8px,1vw,23px);align-items:start}
.urgent-band .stock-row > * {border:0;border-bottom:4px solid transparent;background:var(--paper);background-clip:padding-box}
.urgent-band .stock-row > th {border-radius:7px 0 0 7px}
.urgent-band .stock-row > td {border-radius:0 7px 7px 0}
.urgent-band .qty {background:var(--wash)}
.wide-band {grid-column:1/-1}
.wide-band .section-body {display:grid;grid-template-columns:repeat(var(--columns),minmax(0,1fr));align-items:start}
.wide-band table + table {border-left:1px solid var(--line)}
.empty {grid-column:1/-1;display:grid;justify-items:center;align-content:center;gap:14px;min-height:150px;color:var(--muted);text-align:center}
.empty p {margin:0}
.empty button {font-size:13px;font-weight:650;text-decoration:underline}
.bottom {display:flex;align-items:center;gap:12px;min-height:52px;padding:8px 0;border-top:1px solid var(--line);color:var(--muted);font-size:12px}
.page-position {display:flex;align-items:center;gap:7px;white-space:nowrap}
#page-count {color:var(--ink);font-weight:700;letter-spacing:.025em}
#range {font-size:11px;white-space:nowrap}
.tracks {display:flex;gap:3px;width:clamp(40px,6vw,100px);height:4px;overflow:hidden}
.tracks i {flex:1;background:var(--line);border-radius:3px;overflow:hidden}
.tracks .current {background:var(--muted)}
#progress {background:var(--brand);height:100%;width:100%;display:block;transform-origin:left;transform:scaleX(0)}
.playback {margin-left:auto;display:flex;align-items:center;gap:5px}
.playback select {height:32px;margin-left:3px;padding:0 4px;background:transparent;color:var(--muted);border:0;border-radius:5px;font-size:12px}
.playback option {background:var(--paper);color:var(--ink)}
#play .run-icon,.paused .pause-icon {display:none}
#play.paused .run-icon {display:block}
@media (min-width:720px) {#board {--columns:2}}
@media (min-width:1200px) {#board {--columns:3}}
@media (min-height:900px) {#board {--row-height:35px;--head-height:38px;--block-gap:10px}}
@media (min-height:1350px) {#board {--row-height:51px;--head-height:54px;--block-gap:15px}}
@media (min-height:1850px) {#board {--row-height:67px;--head-height:68px;--block-gap:19px}.topbar {min-height:94px}.bottom {min-height:78px}}
@media (max-width:1099px),(max-height:620px) {
  .workspace {grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr)}
  .rail {flex-direction:row;align-items:center;gap:18px;padding:10px var(--pad);border:0}
  .priority {width:auto;min-width:140px;min-height:0;padding:9px 12px;border-radius:8px;display:grid;grid-template-columns:auto auto;align-items:baseline;justify-content:start;gap:3px 6px}
  .priority-label {grid-column:1/-1;font-size:11px}
  .priority-label .icon,.priority .filter-arrow {display:none}
  .priority-number {font-size:27px;margin:0}
  .priority-note {font-size:10px;margin:0}
  .overview {flex:1}.total {justify-content:flex-start;gap:8px}
  .total-label {font-size:11px}.total strong {font-size:14px}
  .distribution {height:4px;margin:5px 0}
  .states {display:flex;gap:8px;overflow-x:auto;scrollbar-width:thin}
  .state {flex:none;gap:4px;padding:3px 4px;grid-template-columns:5px auto auto}
  .state::before {width:5px;height:5px}.state-name {font-size:10px}.state-limit {display:none}.state strong {font-size:12px}
  .source {margin:0;padding:0 0 0 14px;gap:2px 6px;border:0;border-left:1px solid #43454a;max-width:165px}
  #update {font-size:11px}.source small,.source-label {font-size:10px}
  #refresh {width:23px;height:23px}
}
@media (max-width:719px) {
  :root {--pad:15px}
  .topbar {min-height:53px;gap:10px}.brand img {width:116px}
  .crumb,.clock {display:none}
  .pill {padding:7px 9px;font-size:12px}.tools {gap:5px}
  .feed-status {font-size:0;margin-right:6px;gap:0}
  .feed-status.warning {font-size:10px;max-width:104px;line-height:1.15;gap:5px}
  .rail {position:relative;gap:10px;flex-wrap:wrap;padding-block:9px}
  .priority {min-width:109px}
  .source {flex-direction:row;flex-wrap:nowrap;flex-basis:100%;max-width:none;padding:0;border:0;gap:6px}
  #update {flex:initial;font-size:10px}.source-label {display:none}
  #refresh {order:2;margin-left:auto;width:22px;height:22px}
  .board-heading {padding:13px 0}.order {margin-top:4px;font-size:10px}h1 {font-size:27px}
  .search {height:32px;padding:0 7px;width:35%}.search input {font-size:12px}
  .bottom {gap:7px;min-height:45px}.tracks {display:none}#range {font-size:10px}
  .icon-button {width:30px;height:30px}.playback {gap:3px}
}
@media (max-width:380px) {#range {display:none}.search {width:33%}.feed-status.warning {max-width:82px}}
@media (max-height:500px) {
  .topbar {min-height:38px;padding-block:3px}.brand img {width:98px}.board-heading {padding:5px 0}
  h1 {font-size:23px}.order {display:none}.rail {padding-block:4px}.priority {padding-block:4px}
  .bottom {min-height:35px;padding-block:2px}#board {--row-height:26px;--head-height:28px;--block-gap:5px}
}
`;
