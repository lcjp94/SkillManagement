// Le moteur de traduction : le texte français est la clé, l'anglais vient du dictionnaire, et rien ne s'efface.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { creerScanner } from '../src/main/core/scan'
import { MARQUE_MESSAGE, appeler } from '../src/main/services/registre'
import { CONTENUS_EN, getCatalogue, skillsEnAnglais } from '../src/shared/data'
import { DICTIONNAIRE_EN } from '../src/shared/dictionnaire-en'
import { creerTraducteur, langueEffective, remplir } from '../src/shared/i18n'
import { lireFichier } from './helpers/disque'
import { creerBancServices, type BancServices } from './helpers/services'

const dico = {
  Enregistrer: 'Save',
  'Projet « {0} » supprimé.': 'Project “{0}” deleted.',
  '{0} sur {1} : {2}': '{2} — step {0} of {1}',
  'Le dossier « {0} » n’existe pas.': 'The folder “{0}” does not exist.',
  'Le dossier « {0} » est vide.': 'The folder “{0}” is empty.',
  Cabinet: 'Law firm'
}
const t = creerTraducteur(dico)

describe('langue effective', () => {
  it('suit le choix, et sinon la langue du système : français pour le français, anglais pour le reste', () => {
    expect(langueEffective('fr', 'en-US')).toBe('fr')
    expect(langueEffective('en', 'fr-FR')).toBe('en')
    expect(langueEffective('auto', 'fr-CA')).toBe('fr')
    expect(langueEffective(undefined, 'fr')).toBe('fr')
    expect(langueEffective('auto', 'en-GB')).toBe('en')
    expect(langueEffective('auto', 'de-DE')).toBe('en')
    expect(langueEffective('auto', 'frisian')).toBe('en')
  })
})

describe('remplir', () => {
  it('remplace les emplacements dans l’ordre des arguments, et laisse ceux sans valeur', () => {
    expect(remplir('a {0} b {1}', ['x', 2])).toBe('a x b 2')
    expect(remplir('a {0} b {1}', ['x'])).toBe('a x b {1}')
    expect(remplir('rien', [])).toBe('rien')
  })

  it('n’écrit jamais « false », « null » ni « undefined » : une condition fausse donne un texte vide', () => {
    expect(remplir('{0} sur le disque{1}{2}', ['6 skills', false, undefined])).toBe('6 skills sur le disque')
    expect(remplir('{0}{1}', [null, 0])).toBe('0')
    expect(creerTraducteur({ '{0} sur le disque{1}': '{0} on disk{1}' }).modele('{0} sur le disque{1}', ['6', false])).toBe('6 on disk')
  })
})

describe('traduire un modèle écrit dans le code', () => {
  it('cherche le texte français tel quel et remplit ses emplacements', () => {
    expect(t.modele('Enregistrer')).toBe('Save')
    expect(t.modele('Projet « {0} » supprimé.', ['Cabinet'])).toBe('Project “Cabinet” deleted.')
    expect(t.modele('{0} sur {1} : {2}', [2, 5, 'Besoins'])).toBe('Besoins — step 2 of 5')
  })
  it('un texte inconnu reste en français, rempli', () => {
    expect(t.modele('Texte jamais traduit {0}', ['ici'])).toBe('Texte jamais traduit ici')
  })
})

describe('traduire un texte déjà rempli (message du processus principal)', () => {
  it('reconnaît un texte exact, puis un modèle à emplacements', () => {
    expect(t.texte('Enregistrer')).toBe('Save')
    expect(t.texte('Projet « Visibilité » supprimé.')).toBe('Project “Visibilité” deleted.')
    expect(t.texte('Le dossier « D:\\x » est vide.')).toBe('The folder “D:\\x” is empty.')
  })
  it('traduit aussi la valeur reconnue quand le dictionnaire la connaît', () => {
    expect(t.texte('Projet « Cabinet » supprimé.')).toBe('Project “Law firm” deleted.')
  })
  it('retrouve l’ordre des emplacements d’un modèle réordonné', () => {
    expect(t.texte('2 sur 5 : Besoins')).toBe('Besoins — step 2 of 5')
  })
  it('choisit le modèle exact, pas un voisin', () => {
    expect(t.texte('Le dossier « a » n’existe pas.')).toBe('The folder “a” does not exist.')
  })
  it('laisse intact ce qui ne ressemble à aucun modèle, et les très longs contenus', () => {
    expect(t.texte('Un texte de la personne')).toBe('Un texte de la personne')
    const long = `Projet « ${'x'.repeat(5000)} » supprimé.`
    expect(t.texte(long)).toBe(long)
    expect(t.texte('')).toBe('')
  })
  it('traduit une réponse sans changer sa forme, et seulement dans les champs de texte', () => {
    const reponse = {
      id: 7,
      ok: true,
      nom: 'Enregistrer',
      category: 'Enregistrer',
      liste: [{ description: 'Projet « Cabinet » supprimé.', slug: 'Enregistrer' }],
      raisons: ['Enregistrer', 'Cabinet'],
      rien: null
    }
    const attendu = {
      id: 7,
      ok: true,
      nom: 'Save',
      category: 'Enregistrer', // une catégorie est un identifiant : l'interface la renvoie telle quelle
      liste: [{ description: 'Project “Law firm” deleted.', slug: 'Enregistrer' }],
      raisons: ['Save', 'Law firm'],
      rien: null
    }
    expect(t.profond(reponse)).toEqual(attendu)
    expect(Object.keys(t.profond(reponse))).toEqual(Object.keys(reponse))
  })
})

// --- Le dictionnaire couvre tout ce que l'application affiche -------------------------------------------------------


const sources = (dossier: string): string[] =>
  readdirSync(dossier, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && /\.tsx?$/.test(e.name) && !/(^|[\\/])(i18n|dictionnaire-en)\.ts$/.test(e.name))
    .map((e) => join(e.parentPath, e.name))

function analyser(fichier: string): ts.SourceFile {
  return ts.createSourceFile(fichier, readFileSync(fichier, 'utf8'), ts.ScriptTarget.Latest, true, fichier.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
}

// Les textes de l'interface : tout t('…') du renderer
function textesInterface(): Map<string, string> {
  const trouves = new Map<string, string>()
  for (const f of sources('src/renderer/src')) {
    const visiter = (n: ts.Node): void => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && (n.expression.text === 't' || n.expression.text === 'tx')) {
        const a = n.arguments[0]
        if (a && (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a))) trouves.set(a.text, f)
      }
      ts.forEachChild(n, visiter)
    }
    visiter(analyser(f))
  }
  return trouves
}

// Les textes du processus principal : les phrases françaises écrites dans le code (messages, libellés, raisons)
const FRANCAIS = /[àâçéèêëîïôûùüœÀÉ’«»…]|\b(le|la|les|un|une|des|du|de|votre|vos|est|pas|pour|avec|dans|sur|cette|vous|ne|que|ou|et|au|aux|par|plus|sans|déjà|aucun|aucune|ce|se|sont|été)\b/i
// Français voulu : texte envoyé à un service d'IA, fichiers écrits sur le disque, lignes de journal, script système
const NON_TRADUITS = new Set([
  'Métier de la personne : {0}.',
  'Besoin du projet : {0}.',
  '{0}Rédige un skill pour : {1}',
  'rédaction déjà en cours',
  '# Instructions pour GitHub Copilot\n',
  '# {0}\n\nDossier créé par SkillManagement{1}.\nVous pouvez y ranger vos fichiers et supprimer ce texte.\n'
])
function textesPrincipal(): Map<string, string> {
  const trouves = new Map<string, string>()
  const ajouter = (t: string, f: string): void => {
    if (t.length < 600 && (/\s/.test(t) || /\.$/.test(t)) && /[A-Za-zÀ-ÿ]{2}/.test(t) && FRANCAIS.test(t.replace(/\{\d+\}/g, '')) && !t.startsWith('{0}\n$retirer')) trouves.set(t, f)
  }
  for (const f of [...sources('src/main'), ...sources('src/shared')]) {
    const visiter = (n: ts.Node): void => {
      if (ts.isImportDeclaration(n)) return
      if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && !ts.isLiteralTypeNode(n.parent)) ajouter(n.text, f)
      else if (ts.isTemplateExpression(n)) ajouter([n.head.text, ...n.templateSpans.map((s, i) => `{${i}}${s.literal.text}`)].join(''), f)
      ts.forEachChild(n, visiter)
    }
    visiter(analyser(f))
  }
  return trouves
}

describe('le dictionnaire anglais', () => {
  it('traduit chaque texte de l’interface', () => {
    expect(textesInterface().size, 'l’analyse du code ne trouve plus rien').toBeGreaterThan(700)
    const manquants = [...textesInterface()].filter(([t]) => DICTIONNAIRE_EN[t] === undefined).map(([t, f]) => `${f} : ${t}`)
    expect(manquants).toEqual([])
  })

  it('traduit chaque message et libellé du processus principal', () => {
    const manquants = [...textesPrincipal()].filter(([t]) => !NON_TRADUITS.has(t) && DICTIONNAIRE_EN[t] === undefined).map(([t, f]) => `${f} : ${t}`)
    expect(manquants).toEqual([])
  })

  it('n’a aucune entrée vide, et n’invente aucun emplacement absent du texte français', () => {
    const emplacements = (s: string): string[] => [...s.matchAll(/\{(\d+)\}/g)].map((m) => m[1]!)
    for (const [fr, en] of Object.entries(DICTIONNAIRE_EN)) {
      expect(en.trim(), `entrée vide : ${fr}`).not.toBe('')
      const permis = new Set(emplacements(fr))
      expect(emplacements(en).filter((e) => !permis.has(e)), `emplacement inconnu : ${fr}`).toEqual([])
    }
  })

  it('ne garde aucun texte français accentué dans les traductions', () => {
    // Une traduction qui contient des lettres accentuées françaises est presque toujours un texte resté en français
    const suspects = Object.entries(DICTIONNAIRE_EN)
      .filter(([fr, en]) => fr !== en && /[àâçéèêëîïôûùüœ]/i.test(en) && !/Français|Doc|Café/.test(en))
      .map(([fr, en]) => `${fr} → ${en}`)
    expect(suspects).toEqual([])
  })

  it('les noms de catégorie du catalogue sont traduits pour l’affichage', () => {
    for (const categorie of ['développement', 'rédaction', 'sécurité', 'réseaux sociaux', 'vidéo', 'juridique', 'enseignement', 'productivité', 'recherche']) {
      expect(DICTIONNAIRE_EN[categorie], categorie).toBeDefined()
    }
  })
})

// --- La frontière entre le processus principal et l'interface ---------------------------------------------------------


describe('réponses du processus principal en anglais', () => {
  let b: BancServices
  beforeEach(async () => {
    b = await creerBancServices({ langue: 'en' })
  })
  afterEach(() => b.nettoyer())

  const erreur = async (p: Promise<unknown>): Promise<string> => {
    const e = await p.then(() => null, (x: Error) => x)
    expect(e!.message.startsWith(MARQUE_MESSAGE)).toBe(true)
    return e!.message.slice(MARQUE_MESSAGE.length)
  }

  it('traduit les erreurs destinées à la personne, y compris « demande invalide »', async () => {
    expect(await erreur(appeler(b.s, 'projets.fiche', { id: 42 } as never))).toBe('Invalid request.')
    expect(await erreur(appeler(b.s, 'projets.fiche', { id: 'inexistant' }))).toBe('This project no longer exists.')
  })

  it('traduit les noms et descriptions du catalogue, sans toucher aux identifiants', async () => {
    const liste = await appeler(b.s, 'catalogue.liste', undefined)
    const revue = liste.find((k) => k.slug === 'revue-contrat')!
    expect(revue.name).toBe('Contract review')
    expect(revue.category).toBe('juridique') // l'identifiant de catégorie reste celui que l'interface renvoie
    expect(revue.description).toMatch(/^Review a contract/)
    const ref = await appeler(b.s, 'referentiels.get', undefined)
    expect(ref.natures.find((n) => n.id === 'juriste')?.name).toBe('Legal / law')
    expect(ref.natures.find((n) => n.id === 'juriste')?.id).toBe('juriste')
  })

  it('la langue se règle dans les Réglages et se relit', async () => {
    const b2 = await creerBancServices()
    try {
      const r = await appeler(b2.s, 'reglages.set', { theme: 'sombre', langue: 'en' })
      expect(r).toEqual({ theme: 'sombre', langue: 'en' })
      expect(await appeler(b2.s, 'reglages.get', undefined)).toEqual({ theme: 'sombre', langue: 'en' })
      // Changer le thème seul ne change pas la langue
      expect(await appeler(b2.s, 'reglages.set', { theme: 'clair' })).toEqual({ theme: 'clair', langue: 'en' })
    } finally {
      await b2.nettoyer()
    }
  })
})

describe('réponses du processus principal en français', () => {
  it('ne touche à rien : les textes restent ceux du code', async () => {
    const b = await creerBancServices()
    try {
      const liste = await appeler(b.s, 'catalogue.liste', undefined)
      expect(liste.find((k) => k.slug === 'revue-contrat')?.name).toBe('Revue de contrat')
      const e = await appeler(b.s, 'projets.fiche', { id: 'inexistant' }).then(() => null, (x: Error) => x)
      expect(e!.message).toBe(`${MARQUE_MESSAGE}Ce projet n’existe plus.`)
    } finally {
      await b.nettoyer()
    }
  })
})

describe('le contenu des skills intégrés en anglais', () => {
  const { skills, scanRules } = getCatalogue()
  const compte = (t: string, re: RegExp): number => (t.match(re) ?? []).length
  const LISTE = /^(- |\d+\. |\d+-\d+\. )/gm

  it('chaque skill intégré a sa traduction, et aucune traduction n’est orpheline', () => {
    expect(Object.keys(CONTENUS_EN).sort()).toEqual(skills.map((k) => k.slug).sort())
  })

  it('garde la structure du texte français : même nom, mêmes titres, mêmes lignes de liste', () => {
    for (const k of skills) {
      const en = CONTENUS_EN[k.slug]!
      const fr = k.content
      expect(en.match(/^name: (.*)$/m)?.[1], k.slug).toBe(fr.match(/^name: (.*)$/m)?.[1])
      expect(compte(en, /^# /gm), `${k.slug} : titres`).toBe(compte(fr, /^# /gm))
      expect(compte(en, /^## /gm), `${k.slug} : sections`).toBe(compte(fr, /^## /gm))
      expect(compte(en, LISTE), `${k.slug} : lignes de liste`).toBe(compte(fr, LISTE))
      expect(/^description:/m.test(en), `${k.slug} : description`).toBe(/^description:/m.test(fr))
    }
  })

  it('ne garde aucune lettre accentuée française, et reste de la taille du français', () => {
    for (const k of skills) {
      const en = CONTENUS_EN[k.slug]!
      expect(en.match(/[àâçéèêëîïôùûœ]/i), k.slug).toBeNull()
      expect(en.length, k.slug).toBeGreaterThan(k.content.length * 0.5)
      expect(en.length, k.slug).toBeLessThan(k.content.length * 1.6)
    }
  })

  it('reste sans danger pour l’analyse : jamais pire que le texte français', () => {
    const scanner = creerScanner(scanRules)
    const ordre = { clean: 0, warning: 1, danger: 2 }
    for (const k of skills) {
      const fr = scanner(`${k.name}\n${k.description}\n${k.content}`).status
      const en = skillsEnAnglais([k])[0]!
      const apres = scanner(`${en.name}\n${en.description}\n${en.content}`).status
      expect(ordre[apres], k.slug).toBeLessThanOrEqual(ordre[fr])
    }
  })

  it('ne change ni l’identifiant, ni la catégorie, ni l’estimation de taille : le conseil reste le même', () => {
    const en = skillsEnAnglais(skills)
    expect(en.map((k) => [k.slug, k.category, k.tokenEstimate, k.tags, k.levels, k.personas])).toEqual(
      skills.map((k) => [k.slug, k.category, k.tokenEstimate, k.tags, k.levels, k.personas])
    )
    expect(en.find((k) => k.slug === 'revue-contrat')).toMatchObject({ name: 'Contract review', content: expect.stringContaining('# Contract review') })
  })

  const profil = { metier: 'juriste', aisance: 'debutant' as const, assistants: ['claude-code' as const], objectifs: ['juridique'] }

  async function installer(langue: 'fr' | 'en'): Promise<{ b: BancServices; slug: string }> {
    const b = await creerBancServices({ langue })
    const conseil = await appeler(b.s, 'onboarding.conseil', profil)
    const slugs = conseil.items.map((i) => i.skill.slug)
    const { projetId } = await appeler(b.s, 'onboarding.terminer', { profil, slugs })
    const r = await appeler(b.s, 'deploiement.apercu', { projetId, assistant: 'claude-code', racine: b.projet })
    expect(r.apercu.lignes.length).toBeGreaterThan(0)
    expect((await appeler(b.s, 'deploiement.appliquer', { projetId, assistant: 'claude-code' })).statut).toBe('applique')
    return { b, slug: slugs[0]! }
  }

  it('en anglais, la fiche, l’analyse et le fichier écrit sur le disque sont en anglais', async () => {
    const { b, slug } = await installer('en')
    try {
      const detail = await appeler(b.s, 'catalogue.detail', { slug })
      expect(detail.content).toBe(CONTENUS_EN[slug])
      expect(detail.description).not.toMatch(/[àâçéèêëîïôùûœ]/i)
      const ecrit = await lireFichier(b.projet, `.claude/skills/${slug}/SKILL.md`)
      expect(ecrit).toContain(CONTENUS_EN[slug]!.split('\n').find((l) => l.startsWith('# '))!)
      expect(ecrit).not.toMatch(/[àâçéèêëîïôùûœ]/i)
    } finally {
      await b.nettoyer()
    }
  })

  it('en français, rien ne change : le fichier écrit garde le texte d’origine', async () => {
    const { b, slug } = await installer('fr')
    try {
      const origine = skills.find((k) => k.slug === slug)!
      const detail = await appeler(b.s, 'catalogue.detail', { slug })
      expect(detail.content).toBe(origine.content)
      const ecrit = await lireFichier(b.projet, `.claude/skills/${slug}/SKILL.md`)
      expect(ecrit).toContain(origine.content.split('\n').find((l) => l.startsWith('# '))!)
    } finally {
      await b.nettoyer()
    }
  })
})
