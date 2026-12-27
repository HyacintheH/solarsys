/**
 * Galerie d'images publiques de la NASA (API officielle sans clé : images-api.nasa.gov).
 * Permet de visualiser et comparer les prises de vues de :
 * - Nancy Grace Roman Space Telescope
 * - James Webb Space Telescope (JWST)
 * - Hubble Space Telescope
 */
export class NasaGallery {
  constructor(telescopesMeta) {
    this.telescopesMeta = telescopesMeta || {};
    this.cache = new Map();
    this.currentDest = null;
    this.currentFilter = "all";
    this.allItems = [];
    this.filteredItems = [];
    this.lightboxIndex = -1;
    this.isOpen = false;

    this._initElements();
    this._bindEvents();
  }

  _initElements() {
    this.modal = document.getElementById("telescope-modal");
    this.closeBtn = document.getElementById("close-telescope-modal");
    this.titleEl = document.getElementById("tel-title");
    this.subtitleEl = document.getElementById("tel-subtitle");
    this.descEl = document.getElementById("tel-desc");
    this.metaDistEl = document.getElementById("tel-dist");
    this.metaConstEl = document.getElementById("tel-const");
    this.metaTypeEl = document.getElementById("tel-type");
    this.highlightsEl = document.getElementById("tel-highlights");
    this.tabsEl = document.getElementById("tel-filter-tabs");
    this.gridEl = document.getElementById("tel-gallery-grid");
    this.statusEl = document.getElementById("tel-gallery-status");
    this.externalLinksEl = document.getElementById("tel-external-links");

    // Lightbox plein écran
    this.lightbox = document.getElementById("tel-lightbox");
    this.lbImg = document.getElementById("lb-img");
    this.lbTitle = document.getElementById("lb-title");
    this.lbBadge = document.getElementById("lb-badge");
    this.lbDate = document.getElementById("lb-date");
    this.lbDesc = document.getElementById("lb-desc");
    this.lbLink = document.getElementById("lb-link");
    this.lbClose = document.getElementById("lb-close");
    this.lbPrev = document.getElementById("lb-prev");
    this.lbNext = document.getElementById("lb-next");
  }

  _bindEvents() {
    if (this.closeBtn) {
      this.closeBtn.addEventListener("click", () => this.close());
    }
    if (this.modal) {
      this.modal.addEventListener("click", (e) => {
        if (e.target === this.modal) this.close();
      });
    }

    if (this.lbClose) {
      this.lbClose.addEventListener("click", () => this.closeLightbox());
    }
    if (this.lbPrev) {
      this.lbPrev.addEventListener("click", () => this.stepLightbox(-1));
    }
    if (this.lbNext) {
      this.lbNext.addEventListener("click", () => this.stepLightbox(1));
    }
    if (this.lightbox) {
      this.lightbox.addEventListener("click", (e) => {
        if (e.target === this.lightbox) this.closeLightbox();
      });
    }

    window.addEventListener("keydown", (e) => {
      if (!this.isOpen) return;
      if (this.lightbox && !this.lightbox.classList.contains("hidden")) {
        if (e.key === "Escape") this.closeLightbox();
        if (e.key === "ArrowLeft") this.stepLightbox(-1);
        if (e.key === "ArrowRight") this.stepLightbox(1);
      } else if (e.key === "Escape") {
        this.close();
      }
    });
  }

  async open(destination) {
    if (!this.modal || !destination) return;
    this.currentDest = destination;
    this.currentFilter = "all";
    this.isOpen = true;

    // Infos statiques
    this.titleEl.textContent = destination.name;
    this.subtitleEl.textContent = destination.subtitle || "";
    this.descEl.textContent = destination.description || "";
    this.metaDistEl.textContent = destination.distanceLabel || "—";
    this.metaConstEl.textContent = destination.constellation || "—";
    this.metaTypeEl.textContent = destination.type || "—";

    this.highlightsEl.innerHTML = "";
    (destination.highlights || []).forEach((item) => {
      const li = document.createElement("li");
      li.textContent = item;
      this.highlightsEl.appendChild(li);
    });

    this._renderFilterTabs(destination.telescopes || []);
    this._renderExternalLinks(destination.telescopes || []);

    this.modal.classList.remove("hidden");
    this.gridEl.innerHTML = "";
    this.statusEl.className = "tel-status loading";
    this.statusEl.innerHTML =
      '<span class="spinner"></span> Connexion aux archives publiques de la NASA (Roman, JWST, Hubble)…';

    try {
      const items = await this._fetchDestinationImages(destination);
      // Si l'utilisateur a fermé ou changé de cible entre-temps, on ignore
      if (!this.isOpen || this.currentDest?.id !== destination.id) return;

      this.allItems = items;
      this._applyFilter(this.currentFilter);
    } catch (err) {
      console.error("Erreur NASA API:", err);
      this.statusEl.className = "tel-status error";
      this.statusEl.textContent =
        "Impossible de joindre l'API publique de la NASA pour le moment. Utilisez les liens directs officiels ci-dessus.";
    }
  }

  close() {
    this.isOpen = false;
    this.closeLightbox();
    if (this.modal) this.modal.classList.add("hidden");
  }

  _renderFilterTabs(telescopes) {
    this.tabsEl.innerHTML = "";

    const createTab = (id, label, color) => {
      const btn = document.createElement("button");
      btn.className = "tel-tab" + (this.currentFilter === id ? " active" : "");
      btn.dataset.filter = id;
      btn.innerHTML = color
        ? `<span class="tel-dot" style="background:${color}"></span>${label}`
        : label;
      btn.addEventListener("click", () => {
        this.currentFilter = id;
        this.tabsEl
          .querySelectorAll(".tel-tab")
          .forEach((b) => b.classList.toggle("active", b.dataset.filter === id));
        this._applyFilter(id);
      });
      this.tabsEl.appendChild(btn);
    };

    createTab("all", "Tous", null);
    telescopes.forEach((telId) => {
      const meta = this.telescopesMeta[telId];
      if (meta) createTab(telId, meta.shortName, meta.color);
    });
  }

  _renderExternalLinks(telescopes) {
    this.externalLinksEl.innerHTML = "";
    telescopes.forEach((telId) => {
      const meta = this.telescopesMeta[telId];
      if (!meta || !meta.galleryUrl) return;
      const a = document.createElement("a");
      a.href = meta.galleryUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.className = "tel-ext-link";
      a.style.borderColor = meta.color;
      a.textContent = `Galerie ${meta.shortName} ↗`;
      this.externalLinksEl.appendChild(a);
    });
  }

  async _fetchDestinationImages(dest) {
    if (this.cache.has(dest.id)) {
      return this.cache.get(dest.id);
    }

    const queriesByTel = dest.nasaQueries || {};
    const fetchTasks = [];

    Object.entries(queriesByTel).forEach(([telId, queryList]) => {
      queryList.forEach((query) => {
        fetchTasks.push(this._searchNasaApi(query, telId));
      });
    });

    const results = await Promise.allSettled(fetchTasks);
    const seenIds = new Set();
    const collected = [];

    results.forEach((res) => {
      if (res.status !== "fulfilled") return;
      res.value.forEach((item) => {
        if (seenIds.has(item.nasaId)) return;
        seenIds.add(item.nasaId);
        collected.push(item);
      });
    });

    // Priorise Roman, puis JWST, puis Hubble pour valoriser les dernières évolutions
    const order = { roman: 0, jwst: 1, hubble: 2 };
    collected.sort((a, b) => (order[a.telescope] ?? 9) - (order[b.telescope] ?? 9));

    // Garde un max raisonnable de photos propres
    const trimmed = collected.slice(0, 24);
    this.cache.set(dest.id, trimmed);
    return trimmed;
  }

  async _searchNasaApi(query, telId) {
    const url = `https://images-api.nasa.gov/search?q=${encodeURIComponent(
      query
    )}&media_type=image&page_size=8`;

    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const rawItems = data?.collection?.items || [];

    return rawItems
      .map((entry) => {
        const meta = entry.data?.[0];
        const thumbLink = entry.links?.find(
          (l) => l.render === "image" && l.href
        );
        if (!meta || !thumbLink) return null;

        // Tente d'utiliser une version medium/large propre pour la lightbox
        const previewUrl = thumbLink.href;
        const largeUrl = previewUrl.replace("~thumb.", "~large.").replace("~small.", "~large.");
        const origUrl = `https://images.nasa.gov/details/${encodeURIComponent(
          meta.nasa_id
        )}`;

        return {
          nasaId: meta.nasa_id,
          title: meta.title || "Observation NASA",
          description: meta.description || "",
          date: meta.date_created
            ? new Date(meta.date_created).toLocaleDateString("fr-FR", {
                year: "numeric",
                month: "long",
                day: "numeric",
              })
            : "Date non précisée",
          telescope: telId,
          thumbUrl: previewUrl,
          largeUrl,
          detailsUrl: origUrl,
          center: meta.center || "NASA",
        };
      })
      .filter(Boolean);
  }

  _applyFilter(filterId) {
    this.filteredItems =
      filterId === "all"
        ? this.allItems
        : this.allItems.filter((item) => item.telescope === filterId);

    this.gridEl.innerHTML = "";

    if (this.filteredItems.length === 0) {
      const meta = this.telescopesMeta[filterId];
      this.statusEl.className = "tel-status empty";
      this.statusEl.textContent =
        filterId === "all"
          ? "Aucune image trouvée dans l'archive NASA pour cette cible. Consultez les galeries officielles ci-dessus."
          : `Aucune archive publique trouvée via l'API pour ${meta ? meta.name : filterId} sur cette cible (les nouvelles images de Roman sont publiées en priorité sur science.nasa.gov/mission/roman-space-telescope/images/).`;
      return;
    }

    this.statusEl.className = "tel-status";
    this.statusEl.textContent = `${this.filteredItems.length} image${
      this.filteredItems.length > 1 ? "s" : ""
    } publique${this.filteredItems.length > 1 ? "s" : ""} de la NASA chargée${
      this.filteredItems.length > 1 ? "s" : ""
    }. Cliquez pour agrandir.`;

    this.filteredItems.forEach((item, index) => {
      const telMeta = this.telescopesMeta[item.telescope] || {
        shortName: item.telescope,
        color: "#00d2ff",
      };

      const card = document.createElement("article");
      card.className = "tel-card";
      card.innerHTML = `
        <div class="tel-card-img-wrap">
          <img src="${item.thumbUrl}" alt="${this._escapeHtml(
        item.title
      )}" loading="lazy">
          <span class="tel-badge" style="background:${telMeta.color}">${
        telMeta.shortName
      }</span>
        </div>
        <div class="tel-card-body">
          <h4>${this._escapeHtml(item.title)}</h4>
          <span class="tel-card-date">${item.date}</span>
        </div>
      `;
      card.addEventListener("click", () => this.openLightbox(index));
      this.gridEl.appendChild(card);
    });
  }

  openLightbox(index) {
    if (!this.lightbox || !this.filteredItems[index]) return;
    this.lightboxIndex = index;
    const item = this.filteredItems[index];
    const telMeta = this.telescopesMeta[item.telescope] || {
      name: item.telescope,
      color: "#00d2ff",
    };

    // Affiche d'abord la miniature pour un affichage instantané, puis bascule sur ~large
    this.lbImg.src = item.thumbUrl;
    const hiRes = new Image();
    hiRes.onload = () => {
      if (this.lightboxIndex === index) {
        this.lbImg.src = item.largeUrl;
      }
    };
    hiRes.src = item.largeUrl;

    this.lbTitle.textContent = item.title;
    this.lbBadge.textContent = telMeta.name;
    this.lbBadge.style.background = telMeta.color;
    this.lbDate.textContent = `${item.date} · ${item.center}`;
    this.lbDesc.textContent =
      item.description.length > 600
        ? item.description.slice(0, 600) + "…"
        : item.description;
    this.lbLink.href = item.detailsUrl;

    this.lightbox.classList.remove("hidden");
  }

  closeLightbox() {
    this.lightboxIndex = -1;
    if (this.lightbox) this.lightbox.classList.add("hidden");
  }

  stepLightbox(delta) {
    if (this.filteredItems.length === 0) return;
    const next =
      (this.lightboxIndex + delta + this.filteredItems.length) %
      this.filteredItems.length;
    this.openLightbox(next);
  }

  _escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
}
