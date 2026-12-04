/**
 * Illustrations animées (SVG + CSS) des étapes d'une commande.
 * Palette Atrium : obsidienne, champagne, crème, terracotta, émeraude.
 * Les animations sont définies dans globals.css (préfixe `qa-ill-`) et
 * respectent `prefers-reduced-motion`.
 */

export type OrderStageVisual =
  | 'payment'
  | 'received'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'pickedUp'
  | 'enRoute'
  | 'delivered'
  | 'cancelled';

const C = {
  // Tons « encre » éclaircis : les scènes sont posées sur un fond obsidienne
  ink: '#323b49',
  inkSoft: '#4a5464',
  skin: '#8d5a3b',
  gold: '#d9b26f',
  goldDeep: '#b88a44',
  cream: '#faf7f2',
  creamDeep: '#efe6d6',
  terra: '#c97b4b',
  terraDeep: '#a85f33',
  green: '#176b54',
  greenSoft: '#2f9475',
  white: '#ffffff',
  steam: '#ffffff',
};

function Floor() {
  return <ellipse cx="160" cy="196" rx="118" ry="10" fill={C.white} opacity="0.06" />;
}

function Sparkle({ x, y, s = 1, delay = 0 }: { x: number; y: number; s?: number; delay?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path
        className="qa-ill-twinkle"
        style={{ animationDelay: `${delay}s` }}
        d="M0 -9 L2.2 -2.2 L9 0 L2.2 2.2 L0 9 L-2.2 2.2 L-9 0 L-2.2 -2.2 Z"
        fill={C.gold}
      />
    </g>
  );
}

function Steam({ x, y, delay = 0, h = 36 }: { x: number; y: number; delay?: number; h?: number }) {
  return (
    <path
      className="qa-ill-steam"
      style={{ animationDelay: `${delay}s` }}
      d={`M${x} ${y} c -7 -${h * 0.22} 7 -${h * 0.38} 0 -${h * 0.6} s 7 -${h * 0.3} 0 -${h * 0.4}`}
      fill="none"
      stroke={C.steam}
      strokeWidth="4"
      strokeLinecap="round"
    />
  );
}

/* ───────────── Paiement Mobile Money ───────────── */
function PaymentScene() {
  return (
    <>
      <Floor />
      <g className="qa-ill-float">
        <rect x="118" y="34" width="84" height="150" rx="16" fill={C.ink} />
        <rect x="125" y="46" width="70" height="120" rx="8" fill={C.cream} />
        <rect x="134" y="58" width="52" height="10" rx="5" fill={C.gold} />
        <rect x="134" y="76" width="36" height="6" rx="3" fill={C.creamDeep} />
        <rect x="134" y="88" width="44" height="6" rx="3" fill={C.creamDeep} />
        <circle cx="160" cy="128" r="18" fill={C.green} />
        <path d="M151 128 l6 6 l12 -13" fill="none" stroke={C.white} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" className="qa-ill-draw" />
        <rect x="150" y="172" width="20" height="4" rx="2" fill={C.inkSoft} />
      </g>
      {[0, 1, 2].map((i) => (
        <g key={i} className="qa-ill-coin" style={{ animationDelay: `${i * 0.6}s` }}>
          <circle cx={92 + i * 68} cy="40" r="11" fill={C.gold} stroke={C.goldDeep} strokeWidth="3" />
          <text x={92 + i * 68} y="44.5" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.goldDeep}>F</text>
        </g>
      ))}
    </>
  );
}

/* ───────────── Commande reçue : ticket qui sort ───────────── */
function ReceivedScene() {
  return (
    <>
      <Floor />
      {/* ticket */}
      <g className="qa-ill-ticket">
        <path d="M128 40 h64 v92 l-8 6 l-8 -6 l-8 6 l-8 -6 l-8 6 l-8 -6 l-8 6 l-8 -6 Z" fill={C.white} stroke={C.creamDeep} strokeWidth="2" />
        <rect x="138" y="52" width="44" height="7" rx="3.5" fill={C.ink} />
        <rect x="138" y="68" width="30" height="5" rx="2.5" fill={C.creamDeep} />
        <rect x="174" y="68" width="8" height="5" rx="2.5" fill={C.gold} />
        <rect x="138" y="80" width="36" height="5" rx="2.5" fill={C.creamDeep} />
        <rect x="178" y="80" width="4" height="5" rx="2" fill={C.gold} />
        <rect x="138" y="92" width="24" height="5" rx="2.5" fill={C.creamDeep} />
        <rect x="138" y="108" width="44" height="2" fill={C.creamDeep} />
        <rect x="160" y="116" width="22" height="6" rx="3" fill={C.goldDeep} />
      </g>
      {/* imprimante */}
      <rect x="96" y="128" width="128" height="58" rx="14" fill={C.ink} />
      <rect x="112" y="122" width="96" height="14" rx="7" fill={C.inkSoft} />
      <rect x="122" y="127" width="76" height="4" rx="2" fill="#0b0e14" />
      <circle cx="198" cy="160" r="6" fill={C.green} className="qa-ill-blink" />
      <rect x="112" y="155" width="48" height="10" rx="5" fill={C.inkSoft} />
      {/* clochette */}
      <g className="qa-ill-ring" style={{ transformOrigin: '246px 70px' }}>
        <path d="M232 92 q0 -26 14 -26 q14 0 14 26 z" fill={C.gold} />
        <rect x="228" y="92" width="36" height="6" rx="3" fill={C.goldDeep} />
        <circle cx="246" cy="62" r="4" fill={C.goldDeep} />
      </g>
      <path d="M270 62 q8 8 0 18 M278 56 q12 14 0 30" fill="none" stroke={C.gold} strokeWidth="3" strokeLinecap="round" className="qa-ill-blink" />
    </>
  );
}

/* ───────────── En préparation : poêle sur le feu ───────────── */
function PreparingScene() {
  return (
    <>
      <Floor />
      {/* plan de cuisson */}
      <rect x="70" y="150" width="180" height="36" rx="10" fill={C.ink} />
      <rect x="84" y="160" width="20" height="8" rx="4" fill={C.inkSoft} />
      <rect x="216" y="160" width="20" height="8" rx="4" fill={C.inkSoft} />
      {/* flammes */}
      {[0, 1, 2, 3, 4].map((i) => (
        <path
          key={i}
          className="qa-ill-flame"
          style={{ animationDelay: `${i * 0.13}s`, transformOrigin: `${128 + i * 16}px 150px` }}
          d={`M${128 + i * 16} 150 q-8 -10 0 -24 q8 14 0 24 z`}
          fill={i % 2 ? C.terra : C.gold}
        />
      ))}
      {/* poêle */}
      <g className="qa-ill-toss" style={{ transformOrigin: '150px 126px' }}>
        <path d="M100 116 h104 q0 22 -26 22 h-52 q-26 0 -26 -22 z" fill={C.inkSoft} />
        <rect x="96" y="110" width="112" height="9" rx="4.5" fill={C.ink} />
        <rect x="204" y="111" width="58" height="8" rx="4" fill={C.goldDeep} />
        <rect x="244" y="110" width="20" height="10" rx="5" fill={C.ink} />
      </g>
      {/* ingrédients qui sautent */}
      <circle className="qa-ill-hop" style={{ animationDelay: '0s' }} cx="132" cy="106" r="7" fill={C.terra} />
      <circle className="qa-ill-hop" style={{ animationDelay: '0.25s' }} cx="152" cy="104" r="6" fill={C.green} />
      <rect className="qa-ill-hop" style={{ animationDelay: '0.5s' }} x="166" y="99" width="12" height="9" rx="3" fill={C.gold} />
      <circle className="qa-ill-hop" style={{ animationDelay: '0.7s' }} cx="186" cy="106" r="5" fill={C.terraDeep} />
      {/* vapeur */}
      <Steam x={128} y={92} delay={0} />
      <Steam x={156} y={88} delay={0.7} h={42} />
      <Steam x={184} y={92} delay={1.3} />
      {/* toque */}
      <g transform="translate(232 34)">
        <g className="qa-ill-float">
          <path d="M6 34 q-14 -4 -8 -18 q6 -12 18 -6 q6 -12 20 -4 q12 -6 16 8 q10 10 -4 20 z" fill={C.white} stroke={C.creamDeep} strokeWidth="2" />
          <rect x="6" y="32" width="38" height="12" rx="3" fill={C.white} stroke={C.creamDeep} strokeWidth="2" />
        </g>
      </g>
    </>
  );
}

/* ───────────── Prête : la cloche se soulève ───────────── */
function ReadyScene() {
  return (
    <>
      <Floor />
      {/* plateau / assiette */}
      <ellipse cx="160" cy="166" rx="96" ry="16" fill={C.creamDeep} />
      <ellipse cx="160" cy="162" rx="84" ry="13" fill={C.white} />
      {/* plat */}
      <ellipse cx="160" cy="152" rx="46" ry="12" fill={C.terra} />
      <circle cx="144" cy="146" r="9" fill={C.terraDeep} />
      <circle cx="166" cy="143" r="10" fill={C.gold} />
      <circle cx="182" cy="149" r="6" fill={C.green} />
      <path d="M138 140 q4 -6 8 0 M172 136 q4 -6 8 0" stroke={C.greenSoft} strokeWidth="3" fill="none" strokeLinecap="round" />
      <Steam x={146} y={132} delay={0.2} h={30} />
      <Steam x={172} y={128} delay={0.9} h={34} />
      {/* cloche */}
      <g className="qa-ill-cloche" style={{ transformOrigin: '228px 150px' }}>
        <path d="M86 150 q0 -74 74 -74 q74 0 74 74 z" fill={C.gold} />
        <path d="M104 140 q6 -40 46 -50" stroke={C.white} strokeOpacity="0.55" strokeWidth="7" fill="none" strokeLinecap="round" />
        <rect x="80" y="148" width="160" height="8" rx="4" fill={C.goldDeep} />
        <circle cx="160" cy="70" r="9" fill={C.goldDeep} />
      </g>
      <Sparkle x={64} y={74} s={1.1} delay={0} />
      <Sparkle x={262} y={58} s={0.9} delay={0.5} />
      <Sparkle x={248} y={118} s={0.7} delay={1} />
      <Sparkle x={78} y={124} s={0.6} delay={1.4} />
    </>
  );
}

/* ───────────── Servie : bon appétit ───────────── */
function ServedScene() {
  return (
    <>
      <Floor />
      <ellipse cx="160" cy="150" rx="88" ry="34" fill={C.creamDeep} />
      <ellipse cx="160" cy="146" rx="74" ry="27" fill={C.white} />
      <ellipse cx="160" cy="142" rx="44" ry="14" fill={C.terra} />
      <circle cx="146" cy="138" r="9" fill={C.terraDeep} />
      <circle cx="168" cy="134" r="10" fill={C.gold} />
      <circle cx="182" cy="142" r="6" fill={C.green} />
      {/* couverts */}
      <g transform="translate(56 98)">
        <rect x="6" y="18" width="6" height="64" rx="3" fill={C.goldDeep} />
        <path d="M0 0 v18 q0 8 9 8 q9 0 9 -8 v-18 M6 0 v14 M12 0 v14" stroke={C.goldDeep} strokeWidth="3.5" fill="none" strokeLinecap="round" />
      </g>
      <g transform="translate(250 98)">
        <path d="M6 0 q10 10 6 36 h-8 z" fill={C.goldDeep} />
        <rect x="4" y="34" width="6" height="48" rx="3" fill={C.goldDeep} />
      </g>
      <Steam x={150} y={122} delay={0} h={32} />
      <Steam x={172} y={118} delay={0.8} h={36} />
      {/* cœurs */}
      {[0, 1, 2].map((i) => (
        <path
          key={i}
          className="qa-ill-heart"
          style={{ animationDelay: `${i * 0.9}s` }}
          d={`M${118 + i * 42} 80 c -6 -8 -18 -2 -12 8 l12 12 l12 -12 c6 -10 -6 -16 -12 -8 z`}
          fill={i === 1 ? C.terra : C.gold}
        />
      ))}
    </>
  );
}

/* ───────────── Récupérée : sac à emporter ───────────── */
function PickedUpScene() {
  return (
    <>
      <Floor />
      <g className="qa-ill-float">
        <path d="M134 74 q0 -30 26 -30 q26 0 26 30" fill="none" stroke={C.goldDeep} strokeWidth="6" strokeLinecap="round" />
        <path d="M104 72 h112 l-10 116 h-92 z" fill={C.creamDeep} />
        <path d="M104 72 h112 l-4 30 h-104 z" fill={C.gold} />
        <circle cx="160" cy="138" r="22" fill={C.ink} />
        <text x="160" y="145" textAnchor="middle" fontSize="20" fontWeight="700" fill={C.gold} fontFamily="Georgia, serif">Q</text>
      </g>
      <g transform="translate(214 58)">
        <circle cx="16" cy="16" r="18" fill={C.green} />
        <path d="M7 16 l6 6 l12 -13" fill="none" stroke={C.white} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" className="qa-ill-draw" />
      </g>
      <Sparkle x={86} y={84} delay={0.3} />
      <Sparkle x={240} y={140} s={0.7} delay={0.9} />
    </>
  );
}

/* ───────────── En route : scooter ───────────── */
function EnRouteScene() {
  return (
    <g clipPath="url(#qa-ill-frame)">
      {/* ville en fond */}
      <g opacity="0.18" className="qa-ill-parallax">
        <rect x="10" y="84" width="34" height="80" fill={C.ink} />
        <rect x="50" y="60" width="28" height="104" fill={C.ink} />
        <rect x="84" y="96" width="40" height="68" fill={C.ink} />
        <rect x="200" y="70" width="30" height="94" fill={C.ink} />
        <rect x="236" y="94" width="44" height="70" fill={C.ink} />
        <rect x="286" y="76" width="30" height="88" fill={C.ink} />
        <rect x="330" y="84" width="34" height="80" fill={C.ink} />
        <rect x="370" y="60" width="28" height="104" fill={C.ink} />
      </g>
      {/* route */}
      <rect x="0" y="164" width="320" height="32" fill={C.inkSoft} />
      <g className="qa-ill-road">
        {Array.from({ length: 10 }).map((_, i) => (
          <rect key={i} x={i * 48} y="178" width="26" height="4" rx="2" fill={C.gold} />
        ))}
      </g>
      {/* scooter */}
      <g className="qa-ill-ride">
        <circle cx="116" cy="160" r="15" fill={C.ink} />
        <circle cx="116" cy="160" r="6" fill={C.creamDeep} />
        <circle cx="206" cy="160" r="15" fill={C.ink} />
        <circle cx="206" cy="160" r="6" fill={C.creamDeep} />
        <path d="M100 150 q10 -26 46 -26 h28 l14 -22 h10 l-12 30 q20 4 26 18 z" fill={C.terra} />
        <rect x="186" y="96" width="6" height="18" rx="3" fill={C.ink} />
        <rect x="180" y="92" width="20" height="6" rx="3" fill={C.ink} />
        {/* coffre de livraison */}
        <rect x="88" y="90" width="46" height="38" rx="6" fill={C.gold} />
        <rect x="88" y="90" width="46" height="10" rx="5" fill={C.goldDeep} />
        <text x="111" y="120" textAnchor="middle" fontSize="15" fontWeight="700" fill={C.ink} fontFamily="Georgia, serif">Q</text>
        {/* livreur */}
        <circle cx="164" cy="72" r="12" fill={C.skin} />
        <path d="M150 70 q0 -18 14 -18 q14 0 14 18 z" fill={C.green} />
        <rect x="148" y="66" width="32" height="5" rx="2.5" fill={C.greenSoft} />
        <path d="M150 118 q4 -32 22 -34 q12 0 18 12 l-8 6 q-4 -6 -8 -4 l-6 22 z" fill={C.green} />
      </g>
      {/* traits de vitesse */}
      <g className="qa-ill-blink" stroke={C.gold} strokeWidth="3" strokeLinecap="round">
        <path d="M40 120 h30" />
        <path d="M26 136 h38" />
        <path d="M46 104 h20" />
      </g>
    </g>
  );
}

/* ───────────── Livrée : à votre porte ───────────── */
function DeliveredScene() {
  return (
    <>
      <Floor />
      <path d="M90 84 l70 -46 l70 46" fill="none" stroke={C.terraDeep} strokeWidth="10" strokeLinejoin="round" strokeLinecap="round" />
      <rect x="104" y="84" width="112" height="104" fill={C.creamDeep} />
      <rect x="140" y="112" width="40" height="76" rx="4" fill={C.terra} />
      <circle cx="172" cy="152" r="3" fill={C.gold} />
      <rect x="114" y="100" width="20" height="20" rx="3" fill={C.white} />
      <rect x="186" y="100" width="20" height="20" rx="3" fill={C.white} />
      {/* sac déposé */}
      <g className="qa-ill-drop">
        <path d="M188 150 h34 l-3 38 h-28 z" fill={C.gold} />
        <path d="M196 150 q0 -12 9 -12 q9 0 9 12" fill="none" stroke={C.goldDeep} strokeWidth="3" />
      </g>
      <g transform="translate(222 40)">
        <circle cx="18" cy="18" r="20" fill={C.green} />
        <path d="M8 18 l7 7 l13 -14" fill="none" stroke={C.white} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" className="qa-ill-draw" />
      </g>
      <Sparkle x={74} y={110} delay={0.2} />
      <Sparkle x={258} y={120} s={0.7} delay={0.8} />
    </>
  );
}

/* ───────────── Annulée ───────────── */
function CancelledScene() {
  return (
    <>
      <Floor />
      <ellipse cx="160" cy="146" rx="80" ry="30" fill="#e5e1da" />
      <ellipse cx="160" cy="142" rx="66" ry="23" fill="#f3f1ed" />
      <g transform="translate(140 104)">
        <circle cx="20" cy="20" r="26" fill="#8a8f98" />
        <path d="M10 10 l20 20 M30 10 l-20 20" stroke={C.white} strokeWidth="5" strokeLinecap="round" />
      </g>
    </>
  );
}

const SCENES: Record<OrderStageVisual, () => React.JSX.Element> = {
  payment: PaymentScene,
  received: ReceivedScene,
  preparing: PreparingScene,
  ready: ReadyScene,
  served: ServedScene,
  pickedUp: PickedUpScene,
  enRoute: EnRouteScene,
  delivered: DeliveredScene,
  cancelled: CancelledScene,
};

export function OrderStageIllustration({
  stage,
  className,
  title,
}: {
  stage: OrderStageVisual;
  className?: string;
  title: string;
}) {
  const Scene = SCENES[stage];
  return (
    <svg
      viewBox="0 0 320 210"
      role="img"
      aria-label={title}
      className={`qa-ill ${className ?? ''}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <clipPath id="qa-ill-frame">
          <rect x="0" y="0" width="320" height="210" rx="18" />
        </clipPath>
      </defs>
      <Scene />
    </svg>
  );
}
