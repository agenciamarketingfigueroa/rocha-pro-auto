// Shared visual rules for the public website and the authenticated internal tools.
export const interfaceStyles = `
:root{--ui-radius:12px}
html body :is(button,.button,.marketplace-link,.contact-button,.send,.whatsapp,.model-button,.vehicle-card,.vehicle-link,.brand-tile,.filter,.tag,.login-link,.tools-nav a,dialog,input:not([type=checkbox]):not([type=radio]),select,textarea){border-radius:var(--ui-radius)!important}
html body :is(.card,.product-card,.resource-section,.resource-card,.page-hit,.hub-post,.post-card,.story-card,.feature-story,.blog-feature,.support-form-box,.support-result,.library-tools,.manual-page-results,.empty-state,.empty,.box,.warn,.notice,.preview,.summary,.original,.candidate,.cart-item,.cart-notice,.quantity-control,.catalog-note,.campaign-box,.product-stage,.about-visual,.about-image,.link-editorial,.all-blog,.match-photo){border-radius:var(--ui-radius)}
html body :is(.product-card,.vehicle-card,.resource-section,.hub-post,.feature-story,.blog-feature,.link-editorial,.about-visual,.about-image,.product-stage,.card-media,.product-visual,.match-photo){overflow:hidden}
html body img:not([src$=".svg"]),html body :is(.product-visual,.card-media,.vehicle-photo,.article-image){border-radius:var(--ui-radius)}
html body a.button.contact-button{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:46px;padding:12px 14px;border:1px solid #e10606;background:#e10606;color:#fff;text-decoration:none;font-size:.875rem;font-weight:750;line-height:1.3;white-space:nowrap;text-align:center;max-width:none;flex-shrink:0}
html body a.button.contact-button:hover{background:#ba0505;border-color:#ba0505;color:#fff}
.contact-button svg{display:block;width:19px;height:19px;flex:0 0 19px}
.mobile-contact{display:none!important}
@media(max-width:760px){
 .rochapro-site{text-align:center}
 .rochapro-site :is(.shell,.hub-shell){width:calc(100% - 32px);padding-inline:0;margin-inline:auto}
 .rochapro-site :is(.header-row,.header-inner,.hub-header-top){height:auto;min-height:76px;align-items:center;justify-content:space-between;gap:10px;padding-block:12px}
 .rochapro-site :is(.brand img,.logo,.hub-logo,.brand-logo){width:clamp(115px,34vw,155px);height:auto}
 .rochapro-site :is(.header-row,.header-inner,.hub-header-top)>a:first-child{min-width:0;flex-shrink:1}
 .rochapro-site :is(.header-row,.header-inner,.hub-header-top)>.contact-button{margin-left:auto}
 .rochapro-site .hub-header-top{flex-wrap:nowrap}
 .tr4-hub .hub-nav,.tr4-hub .hub-breadcrumb{display:none}
 .rochapro-site .breadcrumbs{justify-content:center}
 .rochapro-site .site-header .site-nav{justify-content:center;flex-wrap:wrap;white-space:normal;gap:4px 18px;padding-block:6px}
 .rochapro-site .site-header .site-nav a{padding-block:7px}
 .home-page .header-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px}
 .home-page .header-row>.brand{grid-column:1;grid-row:1;justify-self:start}
 .home-page .header-row>.mobile-contact{display:inline-flex!important;grid-column:2;grid-row:1}
 .home-page .menu-toggle{grid-column:1/-1;grid-row:2;justify-self:center;min-height:40px;padding:6px 22px}
 .home-page .main-menu{grid-column:1/-1;top:100%;text-align:center;align-items:center}
 .home-page .main-menu .desktop-contact{display:none}
 .home-page .main-menu a:not(.login-link){max-width:100%;white-space:normal}
 .rochapro-site .hero{min-height:0}
 .rochapro-site .hero h1{font-size:clamp(2.35rem,9vw,3rem);letter-spacing:-.045em;margin-inline:auto;max-width:100%}
 .rochapro-site .hero-content{padding-block:38px 60px}
 .rochapro-site .hero-photo{height:100%;object-position:65% center}
 .rochapro-site .hero-shade{background:linear-gradient(180deg,#080808ed,#080808c9 60%,#080808a6)}
 .rochapro-site :is(.hero-description,.hero-note,.section-heading>p,.section-head>p,.catalog-intro,.feature-copy>p,.about-copy,.support-grid>div>p,.links-header>p){margin-inline:auto}
 .rochapro-site .hero-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;max-width:420px;margin-inline:auto}
 .rochapro-site .hero-actions :is(.button,.text-link){display:flex;align-items:center;justify-content:center;min-width:0;min-height:52px;width:auto;max-width:none;padding:12px 4px;font-size:.875rem;line-height:1.4;white-space:normal;text-align:center;margin:0}
 .home-page .hero-photo{width:100%;opacity:.8}
 .home-page .hero{flex-direction:column;align-items:stretch}
 .home-page .hero-foot{position:relative;left:auto;right:auto;bottom:auto;justify-content:center;align-items:center;flex-wrap:wrap;gap:12px;padding-bottom:24px;text-align:center}
 .home-page .hero-foot strong{max-width:none}
 .home-page .intro-inner{display:flex;flex-direction:column;align-items:center;text-align:center;gap:8px}
 .home-page .intro-inner :is(p,span){max-width:none;text-align:center}
 .home-page .vehicle-info{flex-direction:column;align-items:center;text-align:center;gap:10px}
 .home-page .model-button{flex-direction:column;align-items:center;justify-content:center}
 .home-page .model-footer{align-items:center;text-align:center}
 .home-page .story-card{display:flex;flex-direction:column;align-items:center}
 .home-page .story-card img{width:100%;height:auto;aspect-ratio:16/9;object-fit:cover}
 .home-page .about-visual img{object-fit:contain}
 .rochapro-site :is(.blog-top h1,.editorial-header h1,.links-header h1){font-size:clamp(2rem,8vw,2.65rem);margin-inline:auto}
 .rochapro-site :is(.hero-caption,.section-heading,.section-head,.catalog-heading,.about-copy,.feature-copy,.road-copy,.article-body,.article-toc,.blog-feature-copy){text-align:center}
 .rochapro-site :is(.catalog-controls,.filters,.categories,.spec-strip>.shell,.article-meta,.post-meta,.vehicle-switch,.support-suggestions,.library-status,.resource-card-top,.resource-actions,.footer-top,.footer-bottom){justify-content:center}
 .rochapro-site :is(.catalog-controls,.section-heading,.results-meta,.count,.model-footer,.footer-top,.footer-bottom){align-items:center;text-align:center}
 .rochapro-site .count{justify-content:center}
 .rochapro-site :is(input,select,textarea){text-align:center}
 .rochapro-site .product-grid,.rochapro-site .kit-links{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
 .rochapro-site :is(.product-card,.card,.kit-link){min-width:0}
 .rochapro-site :is(.product-visual,.card-media){position:relative;display:grid;place-items:center;aspect-ratio:1;height:auto;min-width:0;padding:0;overflow:hidden;background:#fff}
 .rochapro-site :is(.product-visual,.card-media) img{position:absolute;inset:10px;width:calc(100% - 20px);height:calc(100% - 20px);max-width:none;object-fit:contain;object-position:center}
 .rochapro-site .product-code{z-index:1}
 .rochapro-site :is(.product-body,.card-body){min-width:0;padding:16px 8px}
 .rochapro-site :is(.product-body h3,.card h3,.kit-link h3){overflow-wrap:anywhere;hyphens:auto}
 .rochapro-site .photo-note{font-size:.875rem}
 .rochapro-site .kit-link{display:flex;flex-direction:column;padding:16px 8px}
 .rochapro-site .kit-link img{width:100%;height:auto;aspect-ratio:1;object-fit:contain;margin:0 0 14px}
 .rochapro-site .kit-link>.fine:first-child{aspect-ratio:1;display:grid;place-items:center}
 .rochapro-site :is(.post-card .text-link,.kit-link .text-link,.page-hit>.resource-open){align-self:center}
 .rochapro-site .card-actions{flex-direction:column;align-items:stretch;gap:10px}
 .rochapro-site .card-actions .view{text-align:center;align-self:center}
 .rochapro-site .add-cart{width:100%;white-space:normal;min-height:44px}
 .rochapro-site .detail-gallery{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));overflow:visible}
 .rochapro-site .detail-gallery img{width:100%;height:auto;aspect-ratio:1;object-fit:contain}
 .rochapro-site :is(.footer-main,.footer-main nav,.footer-meta,.footer-nav,.revision-link,.road-content,.stage-header){align-items:center;justify-content:center}
 .rochapro-site .footer-contact{margin-inline:auto;text-align:center}
 .rochapro-site .footer-nav{margin-inline:auto}
 .rochapro-site .footer-top img{margin-inline:auto}
 .rochapro-site .quote-row{justify-content:center;flex-wrap:wrap;gap:10px}
 .rochapro-site .quote-row>div{flex:1 1 100%;max-width:none;margin-right:0;text-align:center}
 .rochapro-site:is(.model-page,.revision-page){padding-bottom:140px}
 .rochapro-site .cart-row{justify-content:center;flex-wrap:wrap}
 .rochapro-site .cart-foot #cart-summary{text-align:center}
 .rochapro-site .cart-notice{width:max-content;max-width:calc(100% - 32px);text-align:center}
 .catalog-page .header-inner{flex-wrap:wrap}
 .catalog-page .header-inner>nav{order:3;width:100%;justify-content:center;gap:18px}
 .catalog-page .hero-inner{padding-block:38px 54px;min-height:0}
 .internal-site,.internal-site :is(input,select,textarea,button,.original,.preview){text-align:center}
 .internal-site main{padding-inline:16px}
 .internal-site .box{margin:7vh auto;padding:24px}
 .internal-site .head-shell{flex-direction:column;align-items:center;justify-content:center;gap:14px}
 .internal-site .head-copy{text-align:center}
 .internal-site .head-brand img,.internal-site .brand{margin-inline:auto}
 .internal-site .bar{display:grid;grid-template-columns:1fr;gap:12px;max-width:100%}
 .internal-site .bar .field{width:100%;min-width:0;max-width:none!important}
 .internal-site .layout{grid-template-columns:minmax(0,1fr)}
 .internal-site :is(.actions,.row-actions,.tools-nav){align-items:center;justify-content:center;flex-wrap:wrap}
 .internal-site .actions h2{width:100%}
 .internal-site .photos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;overflow:visible;max-width:100%}
 .internal-site .photos img{display:block;width:100%;height:auto;aspect-ratio:1;object-fit:contain;max-width:100%}
 .internal-site .matches li{display:flex;flex-direction:column;align-items:center;gap:12px}
 .internal-site .match-photo{position:relative;width:100%;max-width:160px;height:auto;aspect-ratio:1}
 .internal-site .match-photo img{position:absolute;inset:8px;width:calc(100% - 16px);height:calc(100% - 16px);object-fit:contain}
 .internal-site .matches button{align-self:center;margin-top:0}
 .internal-site .list{padding-left:0;list-style-position:inside}
 .internal-site .order-row{grid-template-columns:repeat(2,minmax(0,1fr));justify-items:center}
 .internal-site .order-row input{max-width:110px}
 .internal-site .order-row .remove{grid-column:1/-1;justify-self:center}
 .internal-site .candidate-fields{grid-template-columns:1fr}
 .internal-site .candidate-fields .field:first-child{grid-column:auto}
 .internal-site :is(input,select,textarea){font-size:16px}
}
@media(max-width:360px){.rochapro-site :is(.product-body,.card-body,.kit-link){padding-inline:4px}}
`;

let hash = 2166136261;
for (const char of interfaceStyles) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
export const interfaceVersion = (hash >>> 0).toString(16);
export const interfaceLink = `<link rel="stylesheet" href="/assets/interface.css?v=${interfaceVersion}">`;

const whatsappIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none"><path d="M20.5 11.6a8.5 8.5 0 0 1-12.7 7.5L3 20.5l1.4-4.7a8.5 8.5 0 1 1 16.1-4.2Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="m8.5 7.5.9-.2c.2 0 .4.1.5.4l.7 1.6c.1.3.1.5-.1.7l-.6.7c.6 1.3 1.6 2.3 3 2.9l.7-.8c.2-.2.4-.2.6-.1l1.7.8c.3.1.4.3.4.5-.1 1.3-.8 1.9-1.9 1.9-2.7 0-7-3.8-7-6.7 0-.8.4-1.4 1.1-1.7Z" fill="currentColor"/></svg>';
const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export function contactButton(href, className = '', dataContact = false) {
  return `<a class="button contact-button${className ? ' ' + escape(className) : ''}" href="${escape(href)}"${dataContact ? ' data-contact' : ''} target="_blank" rel="noopener noreferrer">${whatsappIcon}<span>Fale Conosco</span></a>`;
}
