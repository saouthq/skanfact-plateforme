// « Sans entreprise » (1.390.485 ; docs/console.md ; serveur/console/comptes.ts), un onglet de Clients : qui s'est inscrit et n'a rien créé, ou n'est plus dans aucune
// équipe. Les derniers inscrits d'abord, avec où chacun s'est arrêté et de quoi le joindre ; le mot qu'on lui écrit est prêt, dans notre messagerie ou sur WhatsApp :
// SkanFact ne l'envoie pas lui-même. Un compte créé pour essayer se range avec les organisations de test.
import { useEffect, useState } from 'react';
import { arretEnMots, lienCourriel, lienWhatsApp, motPour, visiteEnMots, type Compte } from '../comptes.ts';
import { useConsole, useLecture } from '../contexte.ts';
import { dire, maj, phrase, titre } from '../langue.ts';
import { lienDuTelephone, telephoneLisible } from '../telephone.ts';
import { jourCourt, jourDe, jourProche } from '../temps.ts';
import { Alerte, Avatar, Bouton, Dialogue, Icone, Lien, MenuLigne, toast, Vide, Zone } from '../ui.tsx';
import type { ARanger } from './Essai.tsx';

const C = 'console.ecran.cs';
type Donnees = { aujourdhui: string; n: number; lignes: Compte[]; debut: number; parPage: number };

// Le mot, à relire : il part de notre messagerie, ou de WhatsApp quand le numéro est vérifié.
function Ecrire({ c, fermer }: { c: Compte; fermer: () => void }) {
  const { moi } = useConsole();
  const depart = motPour(c, moi.nom);
  const [texte, setTexte] = useState(depart.texte);
  // Une fois emporté (copié, dans la messagerie, sur WhatsApp), le mot retouché n'est plus une saisie à perdre : la fenêtre se ferme sans rien demander.
  const [emporte, setEmporte] = useState(depart.texte);
  const copier = () => { void navigator.clipboard?.writeText(texte).then(() => { setEmporte(texte); toast(phrase(`${C}.copie`)); }, () => toast(phrase('console.ecran.compte.copie_impossible'), true)); };
  return (
    <Dialogue titre={titre(`${C}.ecrire_a`, { nom: c.nom })} titreDonnee sous={c.email} sousDonnee fermer={fermer}
      pied={<>
        <Bouton icone="copier" onClick={copier}>{titre(`${C}.copier`)}</Bouton>
        {c.telephone ? <Lien href={lienWhatsApp(c.telephone, texte)} ailleurs icone="bulle" onClick={() => setEmporte(texte)}>{titre(`${C}.whatsapp`)}</Lien> : null}
        <Lien href={lienCourriel(c.email, { objet: depart.objet, texte })} ton="principal" icone="courriel" onClick={() => setEmporte(texte)}>{titre(`${C}.messagerie`)}</Lien>
      </>}>
      <div className="c-cs-message" data-saisie={texte === depart.texte || texte === emporte ? '' : 'retouche'}>
        <Zone libelle={titre(`${C}.message`)} aide={phrase(`${C}.message_aide`)} valeur={texte} changer={setTexte} max={2000} premier />
      </div>
    </Dialogue>
  );
}

export function Comptes({ q, effacer, direction, ranger, tour }: { q: string; effacer: () => void; direction: boolean; ranger: (c: ARanger) => void; tour: number }) {
  const [debut, setDebut] = useState(0);
  useEffect(() => { setDebut(0); }, [q]);
  const [l, relire] = useLecture<Donnees>(`/console/comptes?${new URLSearchParams({ ...(q ? { q } : {}), debut: String(debut) }).toString()}`, 'comptes');
  // Un compte rangé, ou remis : la liste se relit.
  useEffect(() => { if (tour) relire(); }, [tour, relire]);
  const [ecrire, setEcrire] = useState<Compte | null>(null);
  const lu = l.etat === 'lu' ? l.donnees : null;
  return (
    <>
      <p className="c-lc-aide"><Icone nom="info" taille={16} /><span>{phrase(`${C}.aide`)}</span></p>
      {l.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
      {!lu ? (l.etat === 'lecture' ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null)
        : !lu.n ? (q ? <Vide icone="chercher"><span>{phrase(`${C}.rien_trouve`)}</span> <Bouton ton="discret" petit onClick={effacer}>{titre('console.ecran.clients.effacer')}</Bouton></Vide> : <Vide icone="personne">{phrase(`${C}.vide`)}</Vide>)
          : (
            <>
              <ul className="c-cs-liste">
                {lu.lignes.map((c) => {
                  const a = arretEnMots(c, lu.aujourdhui), vu = visiteEnMots(c, lu.aujourdhui), jour = jourDe(c.inscritLe);
                  return (
                    <li key={c.id} className="c-cs-ligne">
                      <Avatar nom={c.nom} />
                      <div className="c-cs-qui">
                        <b data-donnee>{c.nom}</b>
                        <span data-donnee>{c.email}</span>
                      </div>
                      <div className="c-cs-ou">
                        <span className={`c-au-ou c-au-ou-${a.ton}`}>{a.mot}</span>
                        <span className="c-sous">{a.suite}</span>
                      </div>
                      <div className="c-cs-quand">
                        <span title={jourCourt(jour)}>{maj(dire(`${C}.inscrit`, { quand: jourProche(jour, lu.aujourdhui) }))}</span>
                        {vu ? <span className="c-sous" {...(vu.titre ? { title: vu.titre } : {})}>{maj(vu.dit)}</span> : null}
                      </div>
                      <div className="c-cs-gestes">
                        {c.telephone ? <a className="c-btn c-btn-petit" href={lienDuTelephone(c.telephone)}><Icone nom="appel" taille={15} /><span className="c-ch-num" data-donnee>{telephoneLisible(c.telephone)}</span></a> : null}
                        <Bouton petit icone="courriel" onClick={() => setEcrire(c)}>{titre(`${C}.ecrire`)}</Bouton>
                        {direction ? <MenuLigne etiquette={titre(`${C}.gestes`, { nom: c.nom })}
                          actions={[{ titre: titre(`${C}.ranger`), sous: phrase(`${C}.ranger_sous`), faire: () => ranger({ id: c.id, nom: c.nom, sorte: 'compte' }) }]} /> : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {lu.n > lu.parPage ? (
                <nav className="c-lc-pied" aria-label={titre('console.ecran.clients.pages')}>
                  <span>{maj(dire(`${C}.pages`, { debut: lu.debut + 1, fin: lu.debut + lu.lignes.length, total: lu.n }))}</span>
                  <span className="c-liste-pied-boutons">
                    <Bouton petit desactive={lu.debut === 0} onClick={() => setDebut(Math.max(0, lu.debut - lu.parPage))}>{titre('console.ecran.clients.precedente')}</Bouton>
                    <Bouton petit desactive={lu.debut + lu.parPage >= lu.n} onClick={() => setDebut(lu.debut + lu.parPage)}>{titre('console.ecran.clients.suivante')}</Bouton>
                  </span>
                </nav>
              ) : null}
            </>
          )}
      {ecrire ? <Ecrire c={ecrire} fermer={() => setEcrire(null)} /> : null}
    </>
  );
}
