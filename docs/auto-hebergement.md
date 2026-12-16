# Exploiter sa propre instance HollyFilms

Pour une première installation, suis le [démarrage rapide](../README.md#installer-hollyfilms). Les commandes suivantes se lancent dans `HollyFilmsV3/selfhost` avec Docker Compose v2.20 ou plus récent. La procédure a été testée avec des conteneurs Linux sur processeur x86-64.

## Où sont mes données ?

| Emplacement                            | Contenu                                                                                                        |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `selfhost/.env`                        | Connexion à Jellyfin, mot de passe PostgreSQL, adresse du site et options. Fichier privé créé par l’assistant. |
| Volume `database`                      | PostgreSQL 18, inscriptions, préférences serveur, avis et notifications.                                       |
| Volume `jellyfin_config`               | Si Jellyfin est intégré, comptes, bibliothèques, progression et métadonnées. Le cache est séparé.              |
| `../media/films` et `../media/series`  | Vidéos du Jellyfin intégré, montées en lecture seule.                                                          |
| Volumes `caddy_data` et `caddy_config` | Certificats et état de Caddy quand HTTPS est activé.                                                           |
| Navigateur                             | Session et préférences du lecteur, par origine et par compte.                                                  |

Garde le fichier `.env` avec la sauvegarde correspondante. Changer `POSTGRES_PASSWORD` dans le fichier ne modifie pas le mot de passe d’une base déjà créée. Ne publie ni les sauvegardes ni la sortie complète de `docker compose config`, qui contient les secrets. Utilise `docker compose config --quiet` pour vérifier le fichier.

Le nom de projet Compose est `hollyfilms`. Pour héberger plusieurs instances sur une machine, donne à chacune un répertoire, un `COMPOSE_PROJECT_NAME` et des ports distincts, dès le premier lancement. Conserve le même nom lors des mises à jour pour retrouver les volumes. Un seul proxy peut écouter sur les mêmes ports 80 et 443.

## Utiliser des dossiers existants

Si tu utilises le Jellyfin intégré, modifie `.env` en indiquant des répertoires absolus **du serveur Docker**. Vérifie que le partage du NAS est monté avant de démarrer.

```dotenv
MOVIES_DIR=/srv/medias/films
SERIES_DIR=/srv/medias/series
```

Exécute `docker compose up -d --wait` puis lance une analyse dans Jellyfin. Les chemins internes restent `/media/films` et `/media/series`. Les médias restent sur le NAS. Les opérations qui écrivent à côté d’une vidéo, par exemple certains téléchargements de sous-titres, nécessitent un autre répertoire inscriptible configuré dans Jellyfin.

Si tu utilises déjà un serveur Jellyfin externe, gère les dossiers et les sauvegardes sur ce serveur.

## Installation manuelle avec Jellyfin existant

Cette méthode fonctionne sans l’assistant et sans créer de compte administrateur supplémentaire.

```sh
umask 077
cp .env.example .env
openssl rand -hex 32
```

Copie la valeur générée dans `POSTGRES_PASSWORD`. Renseigne `JELLYFIN_URL` et `JELLYFIN_API_KEY` dans `.env`. Crée une clé dédiée dans le tableau de bord Jellyfin et vérifie que l’assistant initial Jellyfin est terminé. Le modèle complet est dans [selfhost/.env.example](../selfhost/.env.example).

- Utilise une origine HTTP ou HTTPS sans sous-chemin ni identifiants. Par exemple `http://192.168.1.20:8096`. Le serveur doit être accessible depuis les conteneurs sans page de connexion intermédiaire.
- Sur la même machine, tu peux essayer `http://host.docker.internal:8096` si Jellyfin écoute sur une interface accessible à Docker. Si Jellyfin est lié uniquement à la boucle locale de l’hôte Linux, utilise une interface privée accessible depuis Docker et limite l’accès au réseau nécessaire.
- Pour HTTPS vers Jellyfin, utilise un certificat reconnu par les conteneurs. Le proxy vérifie le certificat.

```sh
docker compose build api web
docker compose run --rm --no-deps -T api node --input-type=module - check < setup.mjs
docker compose up -d --wait
```

Le contrôle vérifie la version et la clé. Lors de chaque démarrage, l’API attend PostgreSQL, exécute les migrations en attente et démarre Fastify. Le site et l’API partagent un espace réseau pour que NGINX puisse relayer `/api` vers `127.0.0.1:3000` et `/jellyfin` vers le serveur média. La base et le port 3000 restent internes.

## Activer HTTPS après installation

Pour un nom DNS public pointant vers le serveur, ouvre les ports TCP 80 et 443 et modifie ces valeurs dans `.env`. Si le domaine a un enregistrement IPv6, vérifie aussi son routage.

```dotenv
DOMAIN=films.example.org
PUBLIC_ORIGIN=https://films.example.org
COMPOSE_PROFILES=jellyfin,https
```

Avec un Jellyfin externe, utilise uniquement `COMPOSE_PROFILES=https`. Lance `docker compose up -d --wait` puis vérifie `docker compose logs --tail=50 caddy`. Le certificat peut prendre quelques instants. Le port local de l’administration Jellyfin reste accessible depuis le serveur ou par tunnel SSH.

## Utiliser un proxy existant

Choisis le mode local dans l’assistant. Dans `.env`, remplace `PUBLIC_ORIGIN` par l’origine HTTPS exacte de ton site (sans chemin). Conserve le profil `jellyfin` si nécessaire et laisse `https` désactivé. En cas de passage depuis Caddy intégré, arrête d’abord celui-ci avec `docker compose --profile https stop caddy`.

Sur le même hôte, dirige le domaine entier vers `127.0.0.1:8080`. Voici un exemple pour ton propre Caddyfile. Adapte le port à `WEB_PORT`.

```caddy
films.example.org {
    reverse_proxy 127.0.0.1:8080
}
```

Si ton proxy tourne dans Docker, connecte-le au réseau Compose de HollyFilms et cible `api:8080` depuis ce réseau. Le serveur web partage l’interface de `api`. N’expose pas les ports internes au réseau public.

Le proxy doit remplacer les en-têtes de provenance envoyés par le client, transmettre le protocole HTTPS, prendre en charge les WebSockets et les requêtes Range, et laisser les flux vidéo passer sans mise en mémoire tampon. Évite de journaliser les paramètres d’URL des vidéos. Utilise un domaine dédié à la racine du site. L’API accepte HTTP sur la boucle locale et demande HTTPS pour les autres origines.

Applique les changements avec `docker compose up -d --wait`. Vérifie la connexion, la reprise d’une vidéo et la navigation dans le film. Un changement d’origine demande une nouvelle connexion et une nouvelle inscription aux notifications sur chaque navigateur.

## Services facultatifs

Toutes les valeurs se règlent dans `selfhost/.env`. Laisse les groupes inutilisés vides. Après modification, lance `docker compose up -d --wait`.

| Fonction                        | Réglages                                                                                                                                                                                                                                                                                                                          |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google                          | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` et `GOOGLE_PASSWORD_KEY`. Génère la clé une fois avec `openssl rand -base64 32`. Déclare dans Google l’URL exacte `https://films.example.org/api/auth/google/callback` adaptée à ton site. Conserve la clé avec la base. [Fonctionnement des comptes](developpement.md#activer-google) |
| Notifications Web Push          | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` et `VAPID_SUBJECT`, par exemple `mailto:admin@example.org`. Garde la même paire lors des mises à jour. [Installation sur téléphone](developpement.md#installer-hollyfilms-et-recevoir-les-notifications)                                                                                  |
| Fiches enrichies                | `TMDB_API_TOKEN`, jeton de lecture de l’API TMDB. [Détails](media-details.md)                                                                                                                                                                                                                                                     |
| Demandes de médias              | `SEERR_URL` et `SEERR_API_KEY` pour ton instance Seerr. [Détails](media-requests.md)                                                                                                                                                                                                                                              |
| Synchronisation des sous-titres | Le moteur est inclus dans l’image API. `SUBTITLE_SYNC_ENABLED=false` le désactive. [Détails](subtitle-sync.md)                                                                                                                                                                                                                    |

Pour générer les clés VAPID dans l’image déployée, exécute cette commande dans un terminal privé.

```sh
docker compose exec -T api node --input-type=module -e "import {generateVAPIDKeys} from 'web-push'; console.log(generateVAPIDKeys())"
```

## Sauvegarder et restaurer

Lance `sh backup.sh` tant que les services sont démarrés. Le script crée un dossier daté dans `selfhost/backups/`. Il vérifie la table des matières de l’export PostgreSQL et arrête brièvement le Jellyfin intégré pour archiver sa configuration. Copie le dossier **avec son fichier caché `.env`** sur un stockage privé hors du serveur. Sauvegarde séparément les vidéos et tout serveur Jellyfin externe. Caddy peut renouveler ses certificats sur la nouvelle machine.

Pour restaurer, utilise une **nouvelle installation avec des volumes vides**. Ne lance pas l’assistant. Copie la sauvegarde sur le serveur et place-toi dans le répertoire `selfhost` du nouveau clone.

```sh
BACKUP=/chemin/vers/la-sauvegarde
git checkout "$(cat "$BACKUP/revision")"
install -m 600 "$BACKUP/.env" .env
docker compose up -d --wait db
docker compose exec -T db pg_restore -U hollyfilms -d hollyfilms --no-owner --exit-on-error < "$BACKUP/database.dump"
if [ -f "$BACKUP/jellyfin.tar" ]; then
  docker compose run --rm --no-deps -T --entrypoint tar jellyfin -C /config -xf - < "$BACKUP/jellyfin.tar"
fi
docker compose up -d --build --wait
```

Avant de relancer les services, assure-toi que les dossiers vidéo sont en place et que le domaine vise le bon serveur. Après vérification, reviens sur la branche `master` avec `git switch master` avant la prochaine mise à jour. Pour revenir à une version antérieure après une migration, restaure ensemble la révision, le fichier de configuration et la base sauvegardés avant cette mise à jour.

## Diagnostic

```sh
docker compose ps
docker compose logs --tail=80 api web db
curl -fsS http://127.0.0.1:8080/api/health
curl -fsS http://127.0.0.1:8080/jellyfin/System/Info/Public
curl -fsS http://127.0.0.1:8080/api/showcase
```

Adapte le port si tu as modifié `WEB_PORT`. La première requête vérifie l’API et PostgreSQL, la deuxième le chemin réseau vers Jellyfin, la troisième la lecture du catalogue avec la clé serveur. Un tableau vide est normal sur un nouveau serveur.

- **Clé révoquée** — Crée une autre clé dans Jellyfin, remplace `JELLYFIN_API_KEY` dans `.env` puis lance `docker compose up -d --wait`.
- **Assistant interrompu** — Si `.env` existe, relance `sh install.sh`. Si Jellyfin est déjà initialisé et que le fichier manque, récupère sa clé dans le tableau de bord local. Utilise la configuration manuelle avec `COMPOSE_PROFILES=jellyfin` et `JELLYFIN_URL=http://jellyfin:8096`. Pour une base existante, récupère aussi son mot de passe initial depuis la sauvegarde.
- **Migration en erreur** — Consulte les journaux de `api` et `db`, vérifie l’espace libre et les identifiants d’origine. Conserve les volumes.
- **Arrêt sans perdre les données** — `docker compose down` conserve les volumes nommés. Relance avec `docker compose up -d --wait`.
