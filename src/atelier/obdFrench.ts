// Synthèses des symptômes et hypothèses d’OBDex, sans valeurs ni procédures propres à un moteur.
export type Summary = { symptoms: string; causes: string }

const catalyst = {
  symptoms: 'Voyant moteur, parfois sans changement de comportement. Émissions excessives au contrôle.',
  causes: 'Catalyseur vieilli ou endommagé par des ratés, sonde lambda aval trop lente, fuite sur la ligne d’échappement.',
}
const vapours = 'Voyant moteur, parfois odeur de carburant ou échec au contrôle des émissions.'
const misfire = 'Ralenti irrégulier, vibrations, à-coups ou perte de puissance. Le voyant moteur peut clignoter.'

export const summaries: Record<string, Summary> = {
  P0100: {
    symptoms: 'Ralenti instable, démarrage difficile, calage, surconsommation ou manque de puissance.',
    causes: 'Connecteur du débitmètre débranché ou oxydé, fil coupé, capteur défaillant ou défaut d’alimentation.',
  },
  P0101: {
    symptoms: 'Voyant moteur, hésitation à l’accélération, ralenti irrégulier ou calage.',
    causes:
      'Prise d’air après le débitmètre, élément de mesure encrassé, fuite de ventilation du carter ou filtre à air mal monté.',
  },
  P0128: {
    symptoms: 'Température affichée basse, chauffage insuffisant ou consommation élevée.',
    causes:
      'Thermostat ouvert trop tôt, mesure de température erronée, niveau de liquide bas ou ventilateur en marche permanente.',
  },
  P0135: {
    symptoms: 'Voyant moteur, régulation du mélange plus tardive à froid, hausse des émissions.',
    causes: 'Résistance de chauffage de la sonde lambda, alimentation, fusible, relais ou connecteur défaillant.',
  },
  P0171: {
    symptoms: 'Ralenti instable, calage ou hésitation en accélération.',
    causes: 'Prise d’air après le débitmètre, défaut d’étanchéité du collecteur ou de la ventilation du carter.',
  },
  P0172: {
    symptoms: 'Surconsommation, odeur de carburant, fumée noire ou ralenti instable.',
    causes: 'Injecteur qui fuit, pression de carburant élevée ou électrovanne de purge bloquée ouverte.',
  },
  P0299: {
    symptoms: 'Accélération lente, perte de puissance, mode dégradé ou sifflement.',
    causes: 'Fuite du circuit de suralimentation, défaut de commande du turbo, géométrie variable grippée ou turbo usé.',
  },
  P0300: {
    symptoms: misfire,
    causes: 'Prise d’air, défaut d’allumage sur plusieurs cylindres, alimentation en carburant ou calage de distribution.',
  },
  P0335: {
    symptoms: 'Le démarreur tourne sans démarrage, calage au ralenti ou en roulant, difficulté à redémarrer à chaud.',
    causes: 'Capteur de vilebrequin, connectique ou faisceau dégradé, tension de référence perturbée ou roue cible endommagée.',
  },
  P0340: {
    symptoms: 'Démarrage prolongé, ralenti irrégulier ou perte de puissance.',
    causes: 'Capteur d’arbre à cames, câblage, alimentation de référence, cible ou calage de distribution.',
  },
  P0380: {
    symptoms: 'Démarrage à froid difficile, fumée blanche ou bleue, fonctionnement irrégulier à froid.',
    causes: 'Bougie de préchauffage, relais ou boîtier de commande, connectique ou alimentation.',
  },
  P0401: {
    symptoms: 'Voyant moteur, émissions élevées ou cliquetis en charge sur un moteur essence.',
    causes: 'Conduits EGR encrassés, vanne bloquée fermée, défaut de commande ou mesure incorrecte du débit.',
  },
  P0402: {
    symptoms: 'Ralenti irrégulier, calage, à-coups, fumée noire ou perte de puissance sur diesel.',
    causes: 'Vanne EGR bloquée ouverte, dépôts sur son siège, commande ou mesure du débit incorrecte.',
  },
  P0420: catalyst,
  P0430: catalyst,
  P0455: {
    symptoms: vapours,
    causes: 'Bouchon absent ou mal fermé, durite débranchée ou fissurée, défaut de ventilation ou de purge du réservoir.',
  },
  P0456: {
    symptoms: vapours,
    causes: 'Joint de bouchon usé, défaut d’étanchéité des vannes, durite poreuse ou microfissure du circuit de vapeurs.',
  },
  P2002: {
    symptoms: 'Voyant moteur, parfois sans changement de comportement. Traces de suie possibles à l’échappement.',
    causes:
      'Filtre à particules fissuré ou fondu, mesure de pression différentielle incorrecte ou durites de mesure non étanches.',
  },
  P2463: {
    symptoms: 'Message de filtre à particules plein, puissance réduite ou surconsommation.',
    causes:
      'Régénérations incomplètes, trajets courts, défaut de mesure de pression différentielle ou obstacle à la régénération.',
  },
  U0100: {
    symptoms: 'Plusieurs défauts de communication, indications moteur absentes ou boîte en mode dégradé.',
    causes:
      'Alimentation ou masse du calculateur moteur, faisceau CAN endommagé, connecteur oxydé ou chute de tension au démarrage.',
  },
}

for (let cylinder = 1; cylinder <= 12; cylinder++) {
  summaries['P03' + String(cylinder).padStart(2, '0')] = {
    symptoms: misfire,
    causes:
      'Sur le cylindre ' +
      cylinder +
      ', défaut d’allumage selon le moteur, injecteur ou commande d’injection, compression insuffisante.',
  }
}
