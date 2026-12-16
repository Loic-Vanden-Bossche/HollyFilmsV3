# HollyFilms

**Ta vidéothèque sur ton serveur.** HollyFilms utilise Jellyfin pour lire tes films et séries dans un navigateur. Tu peux reprendre une lecture sur un autre appareil, afficher deux langues de sous-titres, regarder à plusieurs et gérer les accès de tes proches.

Tu as déjà Jellyfin 12 ? Garde ton serveur, tes comptes et tes bibliothèques. Sinon, l’installation prépare aussi Jellyfin, avec deux bibliothèques vides pour tes films et tes séries.

## Installer HollyFilms

Sur un serveur Linux avec **Git** et **[Docker avec Compose v2.20 ou plus récent](https://docs.docker.com/engine/install/)**, exécute ces trois commandes. Utilise un compte qui peut lancer `docker info`.

```sh
git clone https://github.com/Loic-Vanden-Bossche/HollyFilmsV3.git
cd HollyFilmsV3/selfhost
sh install.sh
```

L’assistant te demande comment accéder à Jellyfin, puis où ouvrir HollyFilms.

| Ta situation             | Que saisir ?                                                                                                                                                                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tu pars de zéro          | Appuie sur **Entrée** à la première question. Choisis et confirme un mot de passe de 12 caractères minimum pour **HollyAdmin**.                                                                                                          |
| Tu as déjà Jellyfin 12   | Entre son adresse accessible depuis Docker, par exemple `http://192.168.1.20:8096`. Dans **Jellyfin → Tableau de bord → Clés API**, crée une clé nommée HollyFilms et colle-la dans le terminal.                                         |
| Tu veux essayer en privé | À la question du domaine, appuie sur **Entrée**. Ouvre [localhost:8080](http://localhost:8080) sur la machine qui héberge Docker.                                                                                                        |
| Tu veux un site HTTPS    | Fais pointer ton domaine vers le serveur, avec les ports TCP **80 et 443** libres et accessibles. Entre simplement `films.example.org` en remplaçant cet exemple par ton domaine. Caddy s’occupe du certificat et de son renouvellement. |

Le premier lancement peut prendre plusieurs minutes. Docker construit le site et l’API à partir du dépôt, crée la base PostgreSQL et applique les migrations. Tu n’as besoin ni de Node.js, ni d’un compte GitHub, ni des accès à l’infrastructure de l’auteur.

**Serveur distant sans domaine ?** Depuis ton ordinateur, ouvre un tunnel et garde ce terminal ouvert. Remplace `utilisateur@serveur` par ta connexion SSH. Tu peux ensuite ouvrir [HollyFilms](http://localhost:8080) et, si tu l’as installé avec le script, [Jellyfin](http://localhost:8096).

```sh
ssh -N -L 8080:127.0.0.1:8080 -L 8096:127.0.0.1:8096 utilisateur@serveur
```

> [!IMPORTANT]
> Avec un domaine public, la page d’accueil affiche les titres et affiches de 18 ajouts récents au maximum avant connexion. Le site relaie aussi l’API Jellyfin sous `/jellyfin`. Si tu veux garder ces informations privées, conserve l’accès local par tunnel ou limite l’accès au site à ton réseau privé.

## Première connexion

- **Nouveau Jellyfin** — Connecte-toi avec `HollyAdmin` et le mot de passe choisi. Place tes vidéos dans `HollyFilmsV3/media/films` et `HollyFilmsV3/media/series`. Jellyfin lit ces dossiers en lecture seule. Tu peux aussi [utiliser des dossiers existants sur ton NAS](docs/auto-hebergement.md#utiliser-des-dossiers-existants).
- **Jellyfin existant** — Utilise ton identifiant et ton mot de passe Jellyfin. L’assistant vérifie la clé sans modifier les bibliothèques ni créer de compte. Les droits de ton compte déterminent l’accès à l’administration.
- **Inviter un proche** — La personne demande un compte sur la page de connexion. Ouvre `/admin` puis **Utilisateurs → Demandes d’inscription** pour accepter ou refuser. Un compte approuvé a accès à toutes les bibliothèques par défaut. Tu peux ensuite ajuster ses droits.

## Gérer ton installation

Ces commandes se lancent dans **`HollyFilmsV3/selfhost`**. Le fichier Compose à la racine du dépôt sert au développement.

| Besoin                               | Commande                                                 |
| ------------------------------------ | -------------------------------------------------------- |
| Vérifier les services                | `docker compose ps`                                      |
| Lire les derniers journaux           | `docker compose logs --tail=80 api web db`               |
| Arrêter, puis redémarrer             | `docker compose stop` puis `docker compose up -d --wait` |
| Sauvegarder                          | `sh backup.sh`                                           |
| Appliquer une modification de `.env` | `docker compose up -d --wait`                            |

### Mettre à jour

```sh
sh backup.sh && git pull --ff-only && sh install.sh
```

L’assistant conserve `selfhost/.env` et les volumes existants. La sauvegarde inclut les secrets, la base HollyFilms et la configuration du Jellyfin intégré. Elle interrompt brièvement ce dernier. Conserve une copie privée hors du serveur et sauvegarde tes vidéos séparément. **Évite `docker compose down -v`**, qui supprime les volumes de données.

### Résoudre un problème

| Symptôme                                         | Premier contrôle                                                                                                                                                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Jellyfin inaccessible                            | Utilise son IP réseau ou son nom DNS, sans chemin `/web`. Depuis un conteneur, `localhost` désigne le conteneur lui-même.                                                                                    |
| Page inaccessible depuis ton ordinateur          | Sans domaine, le port 8080 écoute uniquement sur le serveur. Utilise le tunnel SSH ci-dessus.                                                                                                                |
| Port déjà occupé                                 | Pour une installation neuve, lance par exemple `WEB_PORT=8081 JELLYFIN_PORT=8097 sh install.sh`. Si un proxy utilise déjà 80 et 443, [garde ton proxy](docs/auto-hebergement.md#utiliser-un-proxy-existant). |
| Connexion refusée après un changement de domaine | Vérifie que `PUBLIC_ORIGIN` dans `selfhost/.env` correspond exactement à l’adresse du navigateur, puis applique la configuration.                                                                            |
| Catalogue vide                                   | Vérifie les chemins, les permissions et lance une analyse des bibliothèques dans le tableau de bord Jellyfin.                                                                                                |

## Aller plus loin

- [Configuration manuelle, HTTPS, sauvegarde et restauration](docs/auto-hebergement.md)
- [Google, notifications, TMDB et demandes de médias avec Seerr](docs/auto-hebergement.md#services-facultatifs)
- [Fonctionnalités du lecteur](docs/developpement.md#lecteur-intégré) · [Gestion des utilisateurs](docs/developpement.md#gérer-les-inscriptions) · [Sous-titres](docs/subtitles.md)
- [Développer et tester HollyFilms](docs/developpement.md) · [Architecture](docs/architecture.md) · [Infrastructure de l’instance CHBRX](apps/infrastructure/README.md)
