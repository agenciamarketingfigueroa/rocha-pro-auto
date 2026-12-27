// Every internal HTML document receives the same mobile control rule on reload.
export const MOBILE_INPUT_REVISION='mobile-inputs-v1';
export const mobileInputStyles=`
@media (max-width:767px), (hover:none) and (pointer:coarse) {
  html:root:root:root body :is(
    input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]):not([type=image]):not([type=range]):not([type=color]),
    textarea,
    select,
    [contenteditable]:not([contenteditable="false" i])
  ) {
    font-size:16px!important;
    font-size:max(16px,1rem)!important;
  }
  html:root:root:root body :is(input,textarea)::placeholder {
    font-size:inherit!important;
  }
}
`;
export const mobileInputHead=`<meta name="rochapro-ui-version" content="${MOBILE_INPUT_REVISION}"><style id="mobile-inputs-style">${mobileInputStyles}</style>`;

export async function withMobileInputStyles(response,method='GET'){
  if(method==='HEAD'||!response.body||response.status>=300&&response.status<400||!response.headers.get('Content-Type')?.toLowerCase().includes('text/html'))return response;
  const html=await response.text();
  const styled=html.includes('id="mobile-inputs-style"')?html:html.replace(/<\/head\s*>/i,mobileInputHead+'</head>');
  const headers=new Headers(response.headers);
  if(styled!==html){headers.delete('Content-Length');headers.delete('ETag');}
  if(styled!==html||html.includes('id="mobile-inputs-style"'))headers.set('X-RochaPro-UI-Version',MOBILE_INPUT_REVISION);
  return new Response(styled,{status:response.status,statusText:response.statusText,headers});
}
