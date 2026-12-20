// United Jewel Pack logo (circular badge). Drawn as vector paths — the lettering
// is outlined, so it renders identically everywhere without loading a font.
export default function Logo({ className = "", decorative = true }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden={decorative ? "true" : undefined} viewBox="0 0 400 400" role={decorative ? undefined : "img"} aria-label={decorative ? undefined : "United Jewel Pack"} focusable="false">
      <defs>
        <linearGradient id="ujpRing" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#E5354F"/><stop offset=".55" stopColor="#C8102E"/><stop offset="1" stopColor="#8F0B22"/></linearGradient>
        <linearGradient id="ujpRed" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#E5354F"/><stop offset="1" stopColor="#B80D2B"/></linearGradient>
        <clipPath id="ujpClip"><circle cx="200" cy="200" r="178"/></clipPath>
      </defs>
      <circle cx="200" cy="200" r="196" fill="url(#ujpRing)"/>
      <circle cx="200" cy="200" r="178" fill="#fff"/>
      <g clipPath="url(#ujpClip)">
        
        <g opacity=".8">
          <ellipse cx="110" cy="122" rx="48" ry="14" fill="#A9D8D5"/><rect x="62" y="106" width="96" height="16" fill="#BFE5E2"/><ellipse cx="110" cy="106" rx="48" ry="14" fill="#D6F0EE"/><ellipse cx="110" cy="106" rx="38" ry="10" fill="none" stroke="#fff" strokeWidth="2" strokeDasharray="3 3"/>
          <ellipse cx="126" cy="90" rx="42" ry="12" fill="#BFE5E2"/><rect x="84" y="78" width="84" height="12" fill="#CDEBE9"/><ellipse cx="126" cy="78" rx="42" ry="12" fill="#DDF3F1"/>
          <g transform="rotate(-8 262 96)"><rect x="224" y="62" width="66" height="54" rx="6" fill="#F4B4C6"/><rect x="224" y="62" width="66" height="22" rx="6" fill="#F9CFDB"/><rect x="234" y="86" width="46" height="22" rx="3" fill="#FFF6F8"/></g>
          <g transform="rotate(10 306 122)"><rect x="278" y="98" width="62" height="46" rx="5" fill="#F0A2B8"/><rect x="278" y="98" width="62" height="14" rx="5" fill="#F7C4D2"/><rect x="286" y="116" width="46" height="20" rx="3" fill="#FBE0E7"/></g>
        </g>
        
        <path d="M78.9 207Q71.4 207 66.4 204.1Q61.4 201.2 59.3 196Q57.3 190.8 58.7 183.8L64.2 156.1H78.3L72.8 183.6Q71.6 189.6 73.7 192.5Q75.8 195.3 80.6 195.3Q85.1 195.3 87.7 192.6Q90.4 189.9 91.6 183.6L97.1 156.1H111L105.3 184.4Q103.1 195.5 96.5 201.3Q89.9 207 78.9 207Z M110.8 206 120.8 156.1H132.4L152.6 189.4L147.8 189.3L154.4 156.1H168.2L158.2 206H146.6L126.5 172.7L131.3 172.8L124.6 206Z M168.9 206 178.9 156.1H193L183.1 206Z M204.4 206 212.1 167.3H196.8L199 156.1H243.7L241.5 167.3H226.2L218.5 206Z M258.8 175.5H281.9L279.8 186H256.7ZM255.8 195.1H281.9L279.7 206H239.7L249.7 156.1H288.8L286.5 167.1H261.4Z M288.3 206 298.3 156.1H319.9Q327.7 156.1 333.3 158.7Q338.9 161.3 341.9 165.9Q344.9 170.6 344.9 177.1Q344.9 183.7 342.6 189Q340.4 194.4 336.2 198.1Q332.1 201.9 326.4 204Q320.7 206 313.8 206ZM304.7 194.8H314.3Q319.5 194.8 323.2 192.5Q326.9 190.3 328.8 186.5Q330.7 182.7 330.7 177.9Q330.7 174.6 329.3 172.3Q327.9 169.9 325.2 168.6Q322.4 167.4 318.4 167.4H310.1Z" fill="url(#ujpRed)" stroke="#fff" strokeWidth="3" paintOrder="stroke" strokeLinejoin="round"/>
        <path d="M55.1 256.6Q51.5 256.6 48.9 255.4Q46.2 254.3 44.7 252L50.3 246.7Q51.2 248.1 52.5 248.9Q53.7 249.7 55.3 249.7Q57 249.7 58.2 248.7Q59.3 247.7 59.7 245.6L62.3 232.2H51.8L53.1 225.5H72.2L68.3 245.2Q67.4 249.4 65.7 251.9Q64 254.4 61.4 255.5Q58.7 256.6 55.1 256.6Z M83.5 237.3H97.7L96.4 243.7H82.2ZM81.7 249.3H97.7L96.3 256H71.9L78 225.5H101.8L100.5 232.2H85.1Z M108.6 256 104.8 225.5H113.3L116.5 251.9H112L126 225.5H133.9L136.8 251.9H132.6L146.5 225.5H155L139 256H129.8L127.1 233.6H129.7L117.8 256Z M164.3 237.3H178.4L177.2 243.7H163ZM162.5 249.3H178.4L177.1 256H152.6L158.7 225.5H182.6L181.3 232.2H165.9Z M182.1 256 188.2 225.5H196.8L192.1 249.2H206.7L205.3 256Z  M221.8 256 227.9 225.5H240.8Q246.7 225.5 250 228.1Q253.2 230.7 253.2 235.3Q253.2 239.1 251.3 242Q249.5 244.9 246.1 246.5Q242.7 248 238.1 248H228.2L232.8 244.2L230.4 256ZM232.6 245.2 229.5 241.2H238.5Q241.3 241.2 242.9 239.9Q244.4 238.6 244.4 236.1Q244.4 234.1 243.2 233.2Q241.9 232.3 239.7 232.3H231.4L236 228.2Z M250.4 256 270 225.5H278.5L285.9 256H277.3L271.8 229.6H275.2L259.6 256ZM259 250.1 262.5 243.7H277.4L278.3 250.1Z M305.2 256.6Q300.6 256.6 297.1 254.9Q293.7 253.2 291.8 250.2Q289.9 247.2 289.9 243.2Q289.9 239.2 291.3 235.9Q292.7 232.5 295.2 230.1Q297.7 227.6 301.2 226.3Q304.7 224.9 309 224.9Q313.2 224.9 316.5 226.4Q319.7 227.9 321.4 230.6L315.2 235.6Q314.1 233.9 312.4 233Q310.7 232 308.4 232Q306.2 232 304.4 232.8Q302.6 233.6 301.3 235.1Q300 236.5 299.3 238.4Q298.6 240.4 298.6 242.6Q298.6 244.7 299.5 246.2Q300.4 247.8 302.1 248.6Q303.7 249.5 306 249.5Q308.1 249.5 310 248.6Q311.9 247.8 313.5 245.9L318.6 251Q316 254 312.7 255.3Q309.3 256.6 305.2 256.6Z M330.1 249.4 331.3 239.5 346.8 225.5H357L341.1 239.7L335.3 244.6ZM320.9 256 327 225.5H335.5L329.4 256ZM341.9 256 333.8 243.4 340.1 237.6 351.5 256Z" fill="#16264C" stroke="#fff" strokeWidth="3" paintOrder="stroke" strokeLinejoin="round"/>
        
        <path d="M52 296 C140 272 280 272 350 292 C270 284 150 286 52 296Z" fill="#C8102E"/>
        <path d="M-10 322 C90 300 250 292 410 318 L410 420 L-10 420Z" fill="url(#ujpRing)"/>
        <path d="M-10 346 C110 322 270 318 410 342" fill="none" stroke="#fff" strokeWidth="5" opacity=".75"/>
      </g>
      <circle cx="200" cy="200" r="178" fill="none" stroke="#fff" strokeWidth="4" opacity=".9"/>
      <circle cx="200" cy="200" r="186" fill="none" stroke="#fff" strokeWidth="2" opacity=".55"/>
    </svg>
  );
}
