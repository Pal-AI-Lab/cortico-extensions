---
title: Apprenez de nouveaux talents à Coo
summary: Les extensions de la communauté, et la vôtre peut briller aussi.
---

Le marché des extensions Cortico rassemble les extensions Cortico publiées sur npm : les Worlds emmènent Coo dans les messageries, les jeux et les streams, et les fournisseurs permettent à Coo d’utiliser d’autres modèles. Le marché se synchronise toutes les demi-heures ; il suffit d’installer.

## D’où vient le contenu de la page Découvrir

- Les articles : présentations et événements envoyés par les auteurs d’extensions. Chacun a une carte dans « En ce moment » qui ouvre l’article complet, et reste affiché 30 jours par défaut.
- La une : indiquez dans votre pull request que vous souhaitez la une ; après relecture, l’article rejoint le carrousel en haut de Découvrir. La une affiche votre couverture par défaut ; si vous la voulez animée, ajoutez une vidéo muette en boucle de 8 secondes au plus, et la une la diffusera à la place. Un article à la une n’apparaît plus dans « En ce moment ».
- Les collections : des sélections d’extensions faites par l’équipe éditoriale.
- Les classements et rayons comme « En hausse » : triés automatiquement selon les téléchargements, les notes et la date de publication.

![Proposer un article, c’est ajouter un dossier au dépôt d’index et ouvrir une pull request](images/coo-submit.webp)

## Comment proposer un article

1. **Préparer** : une couverture de 1920×1080 (WebP, 250 Ko au plus) et le texte en chinois et en anglais au format Markdown ; vous pouvez ajouter quelques images.
2. **Envoyer** : créez un dossier sous editorial/posts/ dans le dépôt cortico-extensions, partez de _template et ouvrez une pull request.
3. **Relecture** : une vérification contrôle le format et les tailles, l’équipe éditoriale lit le contenu et les liens externes ; après la fusion, l’article est mis en ligne à la synchronisation suivante, en général dans la demi-heure.
4. **Prolonger** : vous pouvez fixer vous-même le début et la fin ; sinon l’article reste 30 jours à partir de la fusion, ce qui est aussi la durée maximale. Pour un article de moins de 30 jours, une issue vous prévient 7 jours avant la fin : répondez-y avec la nouvelle date.

## Règles de publication

- Un seul article par pull request, qui ne modifie que votre propre dossier. L’extension présentée doit déjà être sur le marché ; un article sans extension doit quand même porter sur Cortico et Coopanion, avec un avatar de l’auteur.
- Une même extension a au plus un article à la une et un article ordinaire en même temps. Quand l’un est retiré, le suivant du même type attend 14 jours, et sur n’importe quelle période de 60 jours le total ne dépasse pas 30 jours.
- Les captures et vidéos montrent l’extension réellement en marche, et les visuels sont les vôtres ou utilisés avec autorisation.
- Pas de prix, de promotions, de publicité ni d’appels vers d’autres plateformes (numéros de groupe, comptes sociaux, QR codes), pas de dénigrement d’autres extensions ou auteurs, et pas d’usurpation des mentions « officiel » ou « certifié ».
- Les liens externes doivent être en https et peuvent mener au dépôt de l’extension, à sa documentation, à son journal des modifications, à sa page de retours ou au règlement d’un événement. Sites de téléchargement, hébergeurs de fichiers, liens raccourcis et pages qui demandent une connexion sont refusés.
- Un article qui enfreint ces règles n’est pas fusionné, et un article déjà en ligne peut être retiré à tout moment.

## Conseils pour un bel article

- Le titre recouvre le bas gauche de la couverture : placez le sujet au centre ou à droite.
- Dites dès la première phrase ce que l’extension permet à Coo de faire.
- Montrez l’extension en situation plutôt que des écrans pleins de texte.
- Pour un événement, mettez les dates, la façon de participer et les récompenses dans un tableau.

Le format, les tailles et les règles de relecture sont dans le [guide de soumission](https://github.com/Pal-AI-Lab/cortico-extensions/blob/main/editorial/README.en.md).
