/**
 * Données des établissements de démonstration burkinabè (fictifs).
 * Les photos de plats viennent de Wikimedia Commons, sous licence libre
 * (CC0 ou CC BY-SA 4.0) : auteur et licence sont repris sur /credits-photos.
 */

export interface ShowcasePhoto {
  /** Nom du fichier sur Wikimedia Commons. */
  commonsFile: string;
  author: string;
  license: 'CC0' | 'CC BY-SA 4.0';
}

export interface ShowcaseDish {
  id: string;
  name: string;
  description: string;
  priceMinor: number;
  prepTimeMinutes: number;
  isFeatured?: boolean;
  photo?: ShowcasePhoto;
}

export interface ShowcaseCategory {
  id: string;
  name: string;
  description: string;
  dishes: ShowcaseDish[];
}

const vineke = (commonsFile: string, license: ShowcasePhoto['license'] = 'CC BY-SA 4.0'): ShowcasePhoto => ({
  commonsFile,
  author: 'Vineke',
  license,
});
const bySa = (commonsFile: string, author: string): ShowcasePhoto => ({
  commonsFile,
  author,
  license: 'CC BY-SA 4.0',
});

const id = (n: number) => `5a0c0000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/* ─────────────── Atrium Lodge · Bobo-Dioulasso ─────────────── */

export const LODGE_MENU: ShowcaseCategory[] = [
  {
    id: id(401),
    name: 'Entrées & salades',
    description: 'Pour ouvrir l’appétit, avec les légumes du marché de Bobo.',
    dishes: [
      { id: id(501), name: 'Salade du jardin', description: 'Laitue, tomates, concombre, oignons rouges et poivron, vinaigrette citron-moutarde.', priceMinor: 2500, prepTimeMinutes: 10, photo: vineke('Plat de salade à Kaya.jpg') },
      { id: id(502), name: 'Salade frisée Atrium', description: 'Frisée, maïs doux, œuf, fromage, jambon et crudités de saison.', priceMinor: 3000, prepTimeMinutes: 10, photo: bySa('La star frisée.jpg', 'Ibrahim Somgalia Guitti') },
      { id: id(503), name: 'Massa de petit mil', description: 'Galettes de mil dorées à la poêle, croustillantes dehors, fondantes dedans.', priceMinor: 1500, prepTimeMinutes: 15, photo: bySa('Galettes de petit mil.jpg', 'Marina Ingrid') },
      { id: id(504), name: 'Samsa de haricot', description: 'Beignets de haricot épicés, servis chauds avec piment frais.', priceMinor: 1500, prepTimeMinutes: 10, photo: vineke('Gnon de haricot.jpg', 'CC0') },
    ],
  },
  {
    id: id(402),
    name: 'Plats du terroir',
    description: 'Les grands classiques burkinabè, mijotés comme à la maison.',
    dishes: [
      { id: id(505), name: 'Riz gras au poisson', description: 'Riz cuit dans une sauce tomate parfumée, carottes, chou et poisson frit.', priceMinor: 3500, prepTimeMinutes: 25, isFeatured: true, photo: bySa('Riz au gras.jpg', 'Zak Le Messager') },
      { id: id(506), name: 'Riz gras du dimanche', description: 'La version généreuse : viande, aubergines, pommes de terre et légumes fondants.', priceMinor: 4000, prepTimeMinutes: 25, photo: vineke('Riz gras dégusté.jpg') },
      { id: id(507), name: 'Tô de petit mil, sauce gombo', description: 'Le plat du pays : tô bien ferme et sauce gombo gluante au soumbala.', priceMinor: 2500, prepTimeMinutes: 15, isFeatured: true, photo: vineke('Tô de petit mil.jpg', 'CC0') },
      { id: id(508), name: 'Babenda aux feuilles', description: 'Feuilles d’oseille et de haricot, brisures de riz, soumbala et poisson fumé.', priceMinor: 3000, prepTimeMinutes: 20, photo: bySa('Super Babenda.jpg', 'Masséni Héma') },
      { id: id(509), name: 'Riz sauce feuille & poisson', description: 'Riz blanc moulé, sauce aux feuilles d’épinard et poisson braisé.', priceMinor: 3500, prepTimeMinutes: 20, photo: bySa('Plat de riz à la sauce épinard.jpg', 'Ibrahim Somgalia Guitti') },
      { id: id(510), name: 'Pintade au dolo en canari', description: 'Pintade fermière mijotée lentement au dolo de petit mil, dans son canari en terre.', priceMinor: 7500, prepTimeMinutes: 35, isFeatured: true, photo: bySa('Pintades au dolo de petit mil, goût du Burkina.jpg', 'Royaume Saraï') },
      { id: id(511), name: 'Ragoût de bœuf aux pommes de terre', description: 'Bœuf tendre et pommes de terre dans une sauce tomate épicée.', priceMinor: 4000, prepTimeMinutes: 25, photo: vineke('Ragout de pomme de terre.jpg') },
    ],
  },
  {
    id: id(403),
    name: 'Grillades au feu de bois',
    description: 'Braisées devant vous sur la terrasse, chaque soir dès 18 h.',
    dishes: [
      { id: id(512), name: 'Poulet bicyclette braisé', description: 'Poulet local mariné à l’ail et au gingembre, braisé lentement. Servi avec alloco ou attiéké.', priceMinor: 6000, prepTimeMinutes: 30, isFeatured: true, photo: bySa('Poulet braisé au Burkina Faso.jpg', 'Lionoor20') },
      { id: id(513), name: 'Capitaine de Samendéni braisé', description: 'Darne de capitaine du lac de Samendéni, oignons fondants et crudités.', priceMinor: 8500, prepTimeMinutes: 30, isFeatured: true, photo: bySa('Assiette de crudité au poisson de samendeni.jpg', 'Marina Ingrid') },
      { id: id(514), name: 'Carpe braisée, salsa fraîche', description: 'Carpe entière braisée, salsa de tomate, concombre, poivron et persil.', priceMinor: 7000, prepTimeMinutes: 30, photo: bySa('Assiette de poisson braisé aux légumes.jpg', 'Marina Ingrid') },
      { id: id(515), name: 'Pintadeaux fumés au bois', description: 'Pintadeaux fumés puis grillés, à partager à deux.', priceMinor: 6500, prepTimeMinutes: 30, photo: bySa('Volaille fumée au Burkina Faso.jpg', 'Hadepté') },
    ],
  },
  {
    id: id(404),
    name: 'Douceurs',
    description: 'Fraîches et légères, pour finir en beauté.',
    dishes: [
      { id: id(516), name: 'Gapal au lait caillé', description: 'Semoule de mil au lait caillé sucré, servie bien fraîche.', priceMinor: 1500, prepTimeMinutes: 5, photo: vineke('Gapal.jpg', 'CC0') },
      { id: id(517), name: 'Dèguè de mil au yaourt', description: 'Couscous de mil au yaourt onctueux, une pointe de vanille.', priceMinor: 1500, prepTimeMinutes: 5, photo: vineke('Bouilli de petit mil au yaourt.jpg') },
    ],
  },
  {
    id: id(405),
    name: 'Boissons locales',
    description: 'Jus maison pressés chaque matin.',
    dishes: [
      { id: id(518), name: 'Zoom-koom au gingembre', description: 'Boisson de mil, tamarin et gingembre, servie glacée.', priceMinor: 1000, prepTimeMinutes: 2, photo: vineke('Bidon de Zoom Koom.jpg') },
      { id: id(519), name: 'Jus de petit mil frais', description: 'Jus de mil du champ, doux et désaltérant.', priceMinor: 1000, prepTimeMinutes: 2, photo: bySa('Jus de petit mil frais du champ.jpg', 'Royaume Saraï') },
      { id: id(520), name: 'Bissap glacé à la menthe', description: 'Infusion de fleurs d’hibiscus, menthe fraîche.', priceMinor: 1000, prepTimeMinutes: 2 },
      { id: id(521), name: 'Jus de gingembre maison', description: 'Gingembre frais pressé, citron et une touche d’ananas.', priceMinor: 1000, prepTimeMinutes: 2 },
    ],
  },
];

/* ─────────────── Atrium Grill · Ouagadougou ─────────────── */

export const GRILL_MENU: ShowcaseCategory[] = [
  {
    id: id(421),
    name: 'Grillades',
    description: 'Poulets et volailles braisés à la commande.',
    dishes: [
      { id: id(601), name: 'Poulet braisé & frites', description: 'Demi-poulet braisé, frites maison et salade d’oignons au citron.', priceMinor: 5500, prepTimeMinutes: 25, isFeatured: true, photo: bySa('Restaurant au Burkina Faso.jpg', 'Lionoor20') },
      { id: id(602), name: 'Poulets grillés à la braise', description: 'Poulets de chair grillés, marinade piment-ail, servis entiers.', priceMinor: 6000, prepTimeMinutes: 30, photo: bySa('Poulet grillé!.JPG', 'PrincessChaai') },
      { id: id(603), name: 'Poulet du Faso entier', description: 'Poulet bicyclette entier sur la braise, à partager à deux ou trois.', priceMinor: 9000, prepTimeMinutes: 35, isFeatured: true, photo: bySa('Poulet du Burkina faso.jpg', 'Lionoor20') },
    ],
  },
  {
    id: id(422),
    name: 'Canaris & sauces',
    description: 'Mijotés lentement dans la terre cuite.',
    dishes: [
      { id: id(604), name: 'Soupe de pintade au dolo', description: 'Bouillon parfumé au dolo, piments doux et morceaux de pintade fondants.', priceMinor: 5000, prepTimeMinutes: 25, isFeatured: true, photo: bySa('Marmite de soupe de pintade au dolo.jpg', 'Masséni Héma') },
      { id: id(605), name: 'Pintade en sauce du chef', description: 'Pintade mijotée, sauce tomate-oignon relevée, servie en canari.', priceMinor: 6000, prepTimeMinutes: 30, photo: bySa('Un plat energetique.jpg', 'Jacoma226') },
      { id: id(606), name: 'Marmite du terroir', description: 'Viandes et légumes mijotés aux épices du marché de Rood-Woko.', priceMinor: 5500, prepTimeMinutes: 30, photo: bySa('Saveurs burkinabè.jpg', 'Jacoma226') },
      { id: id(607), name: 'Riz blanc, sauce maison & poisson', description: 'Riz parfumé, sauce maison onctueuse et poisson frit.', priceMinor: 3500, prepTimeMinutes: 20, photo: bySa('Un classique savoureux.jpg', 'Jacoma226') },
      { id: id(608), name: 'Riz sauce épinard', description: 'Riz blanc et sauce épinard au poisson fumé.', priceMinor: 3000, prepTimeMinutes: 20, photo: bySa('Riz sauce épinard.jpg', 'Masséni Héma') },
    ],
  },
  {
    id: id(423),
    name: 'Fraîcheur & accompagnements',
    description: 'Pour accompagner les grillades ou manger léger.',
    dishes: [
      { id: id(609), name: 'Salade d’avocat', description: 'Avocat bien mûr, feuilles croquantes, oignon et vinaigrette.', priceMinor: 2500, prepTimeMinutes: 10, photo: bySa('Salade d\'avocat simple.jpg', 'Ibrahim Somgalia Guitti') },
      { id: id(610), name: 'Assiette fraîcheur', description: 'Avocat, œufs durs, olives, fromage et charcuterie.', priceMinor: 3000, prepTimeMinutes: 10, photo: bySa('Goûté vite fait (44337).jpg', 'Ibrahim Somgalia Guitti') },
      { id: id(611), name: 'Zamnè aux arachides', description: 'Graines d’acacia cuites, huile d’arachide et piment : un trésor du Sahel.', priceMinor: 2500, prepTimeMinutes: 15, photo: vineke('Plat de Zaminnin.jpg') },
      { id: id(612), name: 'Foura de mil', description: 'Boules de mil à délayer dans le lait caillé sucré.', priceMinor: 1000, prepTimeMinutes: 5, photo: vineke('Foura.jpg', 'CC0') },
    ],
  },
  {
    id: id(424),
    name: 'Boissons',
    description: 'Fraîches, maison et sans alcool.',
    dishes: [
      { id: id(613), name: 'Bissap glacé', description: 'Infusion d’hibiscus sucrée, servie très fraîche.', priceMinor: 800, prepTimeMinutes: 2 },
      { id: id(614), name: 'Jus de gingembre', description: 'Gingembre frais et citron vert.', priceMinor: 800, prepTimeMinutes: 2 },
      { id: id(615), name: 'Jus de tamarin', description: 'Tamarin, vanille et une pointe de menthe.', priceMinor: 800, prepTimeMinutes: 2 },
      { id: id(616), name: 'Eau minérale 1,5 L', description: 'Bouteille fraîche.', priceMinor: 600, prepTimeMinutes: 1 },
    ],
  },
];

/** Photo de couverture d'Atrium Grill (plats locaux dressés sur table). */
export const GRILL_COVER_PHOTO: ShowcasePhoto = bySa(
  'Une table garnie de mets locaux burkinabè 02.jpg',
  'Graine de Bienveillance'
);

/** Panoramas 360° de la visite Atrium Lodge (Poly Haven, CC0). */
export const LODGE_PANORAMA_CREDITS = [
  'pool',
  'qwantani_patio',
  'bush_restaurant',
  'comfy_cafe',
  'hotel_room',
  'hotel_rooftop_balcony',
] as const;

export function commonsFilePageUrl(file: string): string {
  return `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, '_'))}`;
}

export function commonsDownloadUrl(file: string, width = 1600): string {
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replace(/ /g, '_'))}?width=${width}`;
}

/** Toutes les photos utilisées, pour la page des crédits. */
export function allShowcasePhotos(): Array<ShowcasePhoto & { usedFor: string }> {
  const list: Array<ShowcasePhoto & { usedFor: string }> = [];
  for (const [establishment, menu] of [
    ['Atrium Lodge', LODGE_MENU],
    ['Atrium Grill', GRILL_MENU],
  ] as const) {
    for (const category of menu) {
      for (const dish of category.dishes) {
        if (dish.photo) {
          list.push({ ...dish.photo, usedFor: `${establishment} · ${dish.name}` });
        }
      }
    }
  }
  list.push({ ...GRILL_COVER_PHOTO, usedFor: 'Atrium Grill · couverture' });
  return list;
}
