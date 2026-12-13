export const BUNDLED_ICONS = Object.freeze([
  "adguard-home", "audiobookshelf", "authentik", "bazarr", "beszel", "bitwarden", "bookstack",
  "calibre-web", "changedetection", "cloudflare", "cloudflare-zero-trust", "code-server", "dashy",
  "deluge", "discord", "docker", "dozzle", "duplicati", "element", "emby", "excalidraw",
  "filebrowser", "files", "firefly-iii", "firefox", "forgejo", "freshrss", "frigate", "gatus",
  "ghost", "gitea", "github", "gitlab", "glances", "gmail", "google", "grafana", "grocy",
  "hedgedoc", "homarr", "home-assistant", "homebox", "homepage", "immich", "influxdb", "it-tools",
  "jackett", "jellyfin", "jellyseerr", "jenkins", "jitsi-meet", "kavita", "keycloak", "komga",
  "kopia", "kubernetes", "lidarr", "linkding", "mastodon", "matrix", "mattermost", "mealie",
  "miniflux", "minio", "n8n", "navidrome", "netdata", "nextcloud", "nginx", "nginx-proxy-manager",
  "node-red", "nzbget", "ollama", "open-webui", "openwrt", "opnsense", "outline", "overseerr",
  "paperless-ngx", "pfsense", "photoprism", "pi-hole", "plausible", "plex", "portainer",
  "prometheus", "proton-mail", "prowlarr", "proxmox", "qbittorrent", "radarr", "readarr", "reddit",
  "sabnzbd", "searxng", "sentry", "sonarr", "speedtest-tracker", "stirling-pdf", "syncthing",
  "synology", "tailscale", "tautulli", "telegram", "traefik", "transmission", "truenas", "umami",
  "unifi", "unraid", "uptime-kuma", "vaultwarden", "vikunja", "wallabag", "wikijs", "wireguard",
  "wordpress", "youtube"
]);

export function iconPath(slug) {
  return `icons/${slug}.png`;
}

export function iconSlug(path) {
  const match = /^icons\/([a-z0-9-]+)\.png$/.exec(path || "");
  return match && BUNDLED_ICONS.includes(match[1]) ? match[1] : null;
}

export function iconLabel(slug) {
  return slug
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function compact(text) {
  return text.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function hostParts(url) {
  try {
    return new URL(url).hostname.split(".").map(compact);
  } catch {
    return [];
  }
}

export function suggestIcon(name, url) {
  const candidates = [name ? compact(name) : "", ...hostParts(url)];
  for (const candidate of candidates) {
    if (candidate.length < 3) continue;
    const found = BUNDLED_ICONS.find((slug) => compact(slug) === candidate);
    if (found) return iconPath(found);
  }
  return "";
}
