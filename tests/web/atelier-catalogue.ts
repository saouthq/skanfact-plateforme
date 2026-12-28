// L'atelier du catalogue : une quincaillerie, ses rayons (peinture, électricité, plomberie, visserie, outillage), un article sans prix, un autre
// vendu à perte, un qui manque, un kit, deux archivés, et les photos de quelques-uns.
import type { BrowserContextOptions, Page } from 'playwright-core';
import type { atelier } from './atelier-ventes.ts';

type Obj = Record<string, unknown>;
export const LE_28 = new Date('2026-12-28T10:00:00+01:00');
// id, désignation, référence, famille, prix HT, coût, unité, en stock (null : pas suivi), seuil
type Rayon = [string, string, string, string, number, number, string, number | null, number?];
export const ARTICLES: Rayon[] = [
  ['pe-facade', 'Peinture façade blanche 15 L', '6191234500017', 'Peinture', 104.75, 78.2, 'pot', 14, 6],
  ['pe-laque', 'Laque brillante bleu nuit 1 L', '6191234500024', 'Peinture', 24.9, 16.4, 'pot', 9, 4],
  ['pe-enduit', 'Enduit de lissage 5 kg', '6191234500031', 'Peinture', 18.5, 11.2, 'sac', 22, 8],
  ['pe-rouleau', 'Rouleau laine 18 cm', '6191234500048', 'Peinture', 7.9, 3.6, '', 41, 10],
  ['pe-ruban', 'Ruban de masquage 50 m', '6191234500055', 'Peinture', 3.2, 1.35, '', 96, 20],
  ['pe-white', 'White spirit 1 L', '6191234500062', 'Peinture', 8.4, 5.1, '', 17, 6],
  ['el-cable', 'Câble 3G2,5 mm² (couronne de 100 m)', '6191234510016', 'Électricité', 289, 231.5, '', 3, 4],
  ['el-disj', 'Disjoncteur 16 A', '6191234510023', 'Électricité', 14.9, 9.7, '', 35, 10],
  ['el-led', 'Ampoule LED 9 W E27', '6191234510030', 'Électricité', 5.9, 2.85, '', 148, 40],
  ['el-prise', 'Prise double encastrée', '6191234510047', 'Électricité', 12.4, 7.9, '', 52, 15],
  ['el-inter', 'Interrupteur va-et-vient', '6191234510054', 'Électricité', 5, 5.2, '', 44, 15],
  ['el-rallonge', 'Rallonge 5 m avec terre', '6191234510061', 'Électricité', 21.5, 13.8, '', 12, 5],
  ['pl-robinet', 'Robinet mélangeur évier', '6191234520015', 'Plomberie', 89, 61, '', 7, 3],
  ['pl-siphon', 'Siphon PVC 40 mm', '6191234520022', 'Plomberie', 6.9, 3.4, '', 28, 10],
  ['pl-per', 'Tube PER 16 mm (couronne de 50 m)', '6191234520039', 'Plomberie', 94.5, 71, '', 5, 2],
  ['pl-flex', 'Flexible inox 50 cm', '6191234520046', 'Plomberie', 9.8, 5.6, '', 33, 12],
  ['pl-joint', 'Joints fibre 15/21 (sachet de 10)', '6191234520053', 'Plomberie', 3.4, 1.2, 'sachet', 60, 15],
  ['pl-chauffe', 'Chauffe-eau électrique 50 L', '6191234520060', 'Plomberie', 399, 312, '', 2, 2],
  ['vi-bois', 'Vis à bois 4×40 (boîte de 200)', '6191234530014', 'Visserie', 9.6, 5.7, 'boîte', 74, 20],
  ['vi-cheville', 'Chevilles 8 mm (boîte de 100)', '6191234530021', 'Visserie', 6.2, 3.1, 'boîte', 58, 20],
  ['vi-boulon', 'Boulon M10 × 60', '6191234530038', 'Visserie', 1.1, 0.55, '', 310, 100],
  ['vi-equerre', 'Équerre d\'assemblage 50 mm', '6191234530045', 'Visserie', 2.3, 1.05, '', 0, 30],
  ['vi-crochet', 'Crochet X nº 2', '6191234530052', 'Visserie', 1.5, 0.6, '', 120, 30],
  ['ou-perceuse', 'Perceuse à percussion 750 W', '6191234540013', 'Outillage', 219, 158, '', 4, 2],
  ['ou-marteau', 'Marteau de coffreur 500 g', '6191234540020', 'Outillage', 24.5, 14.9, '', 11, 4],
  ['ou-tournevis', 'Tournevis cruciforme PH2', '6191234540037', 'Outillage', 9.9, 5.3, '', 26, 8],
  ['ou-niveau', 'Niveau à bulle 60 cm', '6191234540044', 'Outillage', 32, 20.4, '', 8, 3],
  ['ou-scie', 'Scie égoïne 550 mm', '6191234540051', 'Outillage', 28.5, 17.2, '', 6, 3],
  ['ou-metre', 'Mètre ruban 5 m', '6191234540068', 'Outillage', 11.9, 6.4, '', 31, 10],
  ['ja-tuyau', 'Tuyau d\'arrosage 25 m', '6191234550012', 'Jardin', 59, 38, '', 9, 4],
  ['ja-secateur', 'Sécateur à enclume', '6191234550029', 'Jardin', 27, 16.5, '', 5, 3],
  ['ja-lampe', 'Lampe solaire de jardin', '6191234550036', 'Jardin', 0, 19.8, '', 15, 5],
  ['se-livraison', 'Livraison à domicile', '', '', 25, 0, 'trajet', null],
  ['se-pose', 'Pose d\'un chauffe-eau', '', '', 80, 0, 'forfait', null],
];

export async function monterQuincaillerie(a: ReturnType<typeof atelier>, qui: string, o: { societe?: Obj; articles?: Rayon[]; objets?: [string, Obj][]; nu?: boolean } = {}) {
  const moi = await a.personne(qui);
  const article = ([id, label, code, famille, unitPrice, unitCost, unit, stock, minStock]: Rayon): [string, Obj] => ['catalog', { id, label, description: '', code, famille, unitPrice, unitCost, unit, vatRate: 19,
    tracked: stock !== null, serialized: false, initialQty: stock ?? 0, initialCost: stock === null ? 0 : unitCost, minStock: minStock ?? 0, nature: stock === null ? 'services' : 'marchandises' }];
  const ligne = (itemId: string, qty: number): Obj => { const x = ARTICLES.find((y) => y[0] === itemId); return { itemId, label: x?.[1] ?? 'Kit évier complet', description: '', qty, unit: x?.[6] ?? '', unitPrice: x?.[4] ?? 112, vatRate: 19 }; };
  const autour: [string, Obj][] = o.nu ? [] : [
    ['catalog', { ...article(['pe-ancienne', 'Peinture glycéro 5 L', '6191234500079', 'Peinture', 48, 36, 'pot', 1, 0])[1], archived: '2026-06-14' }],
    ['catalog', { ...article(['ou-meuleuse', 'Meuleuse 115 mm', '6191234540075', 'Outillage', 149, 112, '', 0, 0])[1], archived: '2026-09-02' }],
    ['catalog', { id: 'ki-evier', label: 'Kit évier complet', description: '', code: '6191234560011', famille: 'Plomberie', unitPrice: 112, unitCost: 75.6, unit: '', vatRate: 19, tracked: false, nature: 'marchandises',
      composants: [{ itemId: 'pl-robinet', qty: 1 }, { itemId: 'pl-siphon', qty: 1 }, { itemId: 'pl-flex', qty: 2 }] }],
    ['clients', { id: 'c1', name: 'Entreprise Mabrouk Bâtiment' }],
    ['templates', { id: 't1', name: 'Rénovation salle de bain', type: 'devis', subject: 'Fourniture et pose', lines: [ligne('ki-evier', 1), ligne('pl-chauffe', 1), ligne('se-pose', 1)], discountRate: 0, notes: '' }],
    ['templates', { id: 't2', name: 'Peinture d\'un appartement', type: 'devis', subject: 'Fournitures pour 80 m²', lines: [ligne('pe-facade', 4), ligne('pe-enduit', 6), ligne('pe-rouleau', 3), ligne('pe-ruban', 5)], discountRate: 5, notes: '' }],
    ['templates', { id: 't3', name: 'Commande du mois', type: 'facture', subject: 'Livraison mensuelle', lines: [ligne('vi-bois', 10), ligne('vi-cheville', 10)], discountRate: 0, notes: '' }],
    ['snippets', { id: 's1', name: 'Garantie outillage', text: 'L\'outillage électrique est garanti douze mois à compter de la date de la facture, sur présentation de celle-ci.' }],
    ['snippets', { id: 's2', name: 'Retour des marchandises', text: 'Une marchandise neuve, dans son emballage, se reprend sous sept jours.\nLes câbles coupés ne sont pas repris.' }],
  ];
  // `nu` : ses articles seulement (ni archives, ni kit, ni modèles, ni textes).
  const e = await a.entreprise(moi.jeton, { societe: { name: 'Quincaillerie El Amen', formeJuridique: 'morale', activity: 'commerce', ...o.societe }, objets: [...(o.articles ?? ARTICLES).map(article), ...autour, ...(o.objets ?? [])] });
  const ouvrir = async (hash = '#/catalogue', f: BrowserContextOptions & { avant?: (p: Page) => Promise<unknown> } = {}, jeton = moi.jeton) => {
    const { avant, ...x } = f;
    return a.ouvrir(jeton, e.ent, hash, { ...x, avant: async (p) => { await p.context().clock.setFixedTime(LE_28); if (avant) await avant(p); } });
  };
  // Des photos posées comme la fiche le fait : une petite image jointe, et son identifiant sur l'article. La page qui les joint se referme avant.
  const photographier = async (images: Record<string, string>) => {
    const v = await ouvrir('#/dashboard'), cles: [string, string][] = [];
    for (const [id, svg] of Object.entries(images)) {
      cles.push([id, await v.p.evaluate(async (dessin) => {
        const img = new Image(); img.src = `data:image/svg+xml;utf8,${encodeURIComponent(dessin)}`; await img.decode();
        const c = document.createElement('canvas'); c.width = 240; c.height = 240; const g = c.getContext('2d') as CanvasRenderingContext2D;
        g.fillStyle = '#fff'; g.fillRect(0, 0, 240, 240); g.drawImage(img, 0, 0, 240, 240);
        const blob = await new Promise<Blob>((ok) => { c.toBlob((b) => { ok(b as Blob); }, 'image/jpeg', 0.85); });
        const w = window as unknown as { skanfact: { addAttachments: (x: string, f: File[]) => Promise<{ file: string }[]> } };
        return (await w.skanfact.addAttachments('', [new File([blob], 'photo-article.jpg', { type: 'image/jpeg' })]))[0]?.file ?? '';
      }, svg)]);
    }
    await v.cx.close();
    // La page refermée peut finir d'enregistrer ce qu'elle a trouvé en s'ouvrant : on relit, et on recommence.
    for (const [id, photo] of cles) await a.attendre(() => e.changer('catalog', id, { photo }).then(() => true, () => false), { timeout: 10_000, interval: 300 }).toBe(true);
  };
  return { ...e, moi, ouvrir, photographier };
}
