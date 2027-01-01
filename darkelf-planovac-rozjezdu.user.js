// ==UserScript==
// @name         Dark Elf - Plánovač rozjezdů
// @namespace    https://github.com/goringardevang-alt/darkelf-planovac-rozjezdu
// @version      2.8
// @description  Plán dobývání neutrálek na dnes, zítra a pozítří z jedné i víc tvých zemí: struktura rozjezdu na klik, přeposílky, limit verbu, rozpočet, tlačítko Navrhni (nejmenší verb a ztráty), vyplnění útoku na stránce Vojsko a kontrola odeslaných útoků. Obsahuje Core Utils v2.57.
// @author       Gorin & Claude
// @match        https://www.darkelf.cz/*
// @match        https://www.darkelf.sk/*
// @grant        none
// @homepageURL  https://github.com/goringardevang-alt/darkelf-planovac-rozjezdu
// @supportURL   https://github.com/goringardevang-alt/darkelf-planovac-rozjezdu/issues
// @updateURL    https://raw.githubusercontent.com/goringardevang-alt/darkelf-planovac-rozjezdu/main/darkelf-planovac-rozjezdu.user.js
// @downloadURL  https://raw.githubusercontent.com/goringardevang-alt/darkelf-planovac-rozjezdu/main/darkelf-planovac-rozjezdu.user.js
// ==/UserScript==

// ─────────────────────────────────────────────────────────────
// Dark Elf - Plánovač rozjezdů v2.8 (s Core Utils v2.57)
//
// Sestavený soubor — needituj ho, po aktualizaci by se změny ztratily.
// Chyba nebo nápad: https://github.com/goringardevang-alt/darkelf-planovac-rozjezdu/issues
// ─────────────────────────────────────────────────────────────

if (!window.DarkElfUtils) {
(function() {
    'use strict';

    window.DarkElfUtils = {
        VERSION: '2.57',

        getLeague: function() {
            const isValid = (val) => val && val !== '0' && val.toLowerCase() !== 'default' && val !== '';

            let apiLeague = localStorage.getItem("de_league_api");
            if (isValid(apiLeague)) return apiLeague.toUpperCase();

            let m = window.location.href.match(/[?&](?:l|liga)=([^&]+)/i);
            if (m && isValid(m[1])) return m[1].toUpperCase();

            let hMatch = window.location.host.match(/^([a-z0-9]+)\.darkelf\.cz/i);
            if (hMatch && isValid(hMatch[1]) && hMatch[1].toLowerCase() !== 'www') return hMatch[1].toUpperCase();

            try {
                let b = document.body;
                if (b) {
                    let onload = b.getAttribute('onload') || '';
                    let mOnload = onload.match(/mapStart\(['"](.+?)['"]\)/);
                    if (mOnload && isValid(mOnload[1])) return mOnload[1].toUpperCase();

                    let mText = b.innerHTML.match(/Liga\s+([A-Z0-9]{1,4})(?:[,\s<]|$)/i);
                    if (mText && isValid(mText[1])) return mText[1].toUpperCase();
                }
            } catch(e) {}

            let fallback = localStorage.getItem("de_last_known_league");
            if (isValid(fallback)) return fallback.toUpperCase();

            return 'DEFAULT';
        },

        getGameLeague: function() {
            const isValid = (val) => val && val !== '0' && val.toLowerCase() !== 'default';
            const zVolani = (b) => {
                const m = b && /(?:PageLoad|mapStart|sendTextAreaSpells)\(\s*['"]([^'"]+)['"]/
                    .exec(b.getAttribute('onload') || '');
                return m && isValid(m[1]) ? m[1] : null;
            };
            try {

                let l = zVolani(document.body);
                if (l) return l;
                const tl = document.getElementById('b_send_selected');
                const m = tl && /sendTextAreaSpells\(\s*['"]([^'"]+)['"]/.exec(tl.getAttribute('onclick') || '');
                if (m && isValid(m[1])) return m[1];

                const rodic = window.parent;
                for (let i = 0; rodic && i < rodic.frames.length; i++) {
                    try { l = zVolani(rodic.frames[i].document.body); } catch (e) { l = null; }
                    if (l) return l;
                }
            } catch (e) {  }

            try {
                const api = localStorage.getItem('de_league_api');
                if (isValid(api)) return api;
            } catch (e) {  }
            return this.getLeague();
        },

        fetchPage: async function(url, ttlSekund) {
            const klicCache = 'de_fetch:' + url;
            if (ttlSekund) {
                try {
                    const raw = sessionStorage.getItem(klicCache);
                    const ulozene = raw ? JSON.parse(raw) : null;
                    const P = window.DarkElfUtils.Prihlaseni;
                    const p = (P && P.precti()) || {};
                    const prihlasen = Math.max(p.ts || 0, p.tsId || 0, p.tsCizi || 0);
                    if (ulozene && ulozene.t >= prihlasen && (Date.now() - ulozene.t) < ttlSekund * 1000) {
                        const konecCache = window.DarkElfUtils.Mereni.usek('z cache ' + url);
                        const doc = new DOMParser().parseFromString(ulozene.html, 'text/html');
                        konecCache();
                        return doc;
                    }
                } catch (e) {  }
            }
            window.DarkElfUtils.Net.start(url);
            const konecMereni = window.DarkElfUtils.Mereni.usek('fetch ' + url);
            try {
                const res = await fetch(url, { credentials: 'include' });
                const buffer = await res.arrayBuffer();
                const text = new TextDecoder('windows-1250').decode(buffer);

                if (ttlSekund && text.length < 2000000) {
                    try { sessionStorage.setItem(klicCache, JSON.stringify({ t: Date.now(), html: text })); }
                    catch (e) {  }
                }
                return new DOMParser().parseFromString(text, 'text/html');
            } catch (e) {
                console.error("DarkElfUtils.fetchPage error:", e);
                return null;
            } finally {
                konecMereni();
                window.DarkElfUtils.Net.end();
            }
        },

        injectCSS: function(cssString, id = 'de-custom-styles') {
            if (!document.getElementById(id)) {
                let style = document.createElement('style');
                style.id = id;
                style.innerHTML = cssString;
                document.head.appendChild(style);
            }
        },

        Cache: {
            _getMidnight: function() {
                let d = new Date();
                d.setHours(24, 0, 0, 0);
                return d.getTime();
            },
            _buildKey: function(namespace, identifier) {
                const league = window.DarkElfUtils.getLeague() || 'ALL';
                return `DE_CACHE_${league}_${namespace}_${identifier}`;
            },

            set: function(namespace, identifier, value, expiresAt) {
                const key = this._buildKey(namespace, identifier);
                this._zapomen(namespace, identifier);
                try {
                    if (value === null || value === undefined) {
                        localStorage.removeItem(key);
                        return true;
                    }
                    this._uklidJednouDenne();
                    const text = JSON.stringify({
                        data: value,
                        expires: expiresAt || this._getMidnight()
                    });
                    if (this._zapis(key, text)) return true;
                    this._uklidProsle();
                    if (this._zapis(key, text)) return true;
                    this._uklidCiziLigy();
                    if (this._zapis(key, text)) return true;
                    console.warn('DarkElfUtils.Cache: úložiště je plné, ' + key + ' se neuložil');
                    return false;
                } catch (e) {
                    console.warn('DarkElfUtils.Cache.set:', e && e.message);
                    return false;
                }
            },

            _zapis: function(key, text) {
                try { localStorage.setItem(key, text); return true; }
                catch (e) { return false; }
            },

            _klice: function() {
                const out = [];
                for (let i = 0; i < localStorage.length; i++) {
                    const k = localStorage.key(i);
                    if (k && k.indexOf('DE_CACHE_') === 0) out.push(k);
                }
                return out;
            },

            _uklidProsle: function() {
                this._zapomen();
                const ted = Date.now();
                let smazano = 0;
                this._klice().forEach(k => {
                    const m = String(localStorage.getItem(k) || '').match(/"expires":(\d+)\D*$/);
                    if (m && parseInt(m[1], 10) < ted) { localStorage.removeItem(k); smazano++; }
                });
                return smazano;
            },

            _uklidCiziLigy: function() {
                this._zapomen();
                const liga = window.DarkElfUtils.getLeague() || 'ALL';
                const vlastni = 'DE_CACHE_' + liga + '_';
                let smazano = 0;
                this._klice().forEach(k => {
                    if (k.indexOf(vlastni) === 0) return;
                    if (!/^DE_CACHE_[^_]+_api_/.test(k)) return;
                    localStorage.removeItem(k);
                    smazano++;
                });
                return smazano;
            },

            _uklidJednouDenne: function() {
                const d = new Date();
                const dnes = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
                try {
                    if (localStorage.getItem('de_cache_uklid') === dnes) return;
                    this._uklidProsle();
                    localStorage.setItem('de_cache_uklid', dnes);
                } catch (e) {  }
            },

            _PAMATOVAT: { api_map_json: true, api_treaties_json: true },
            _pamet: {},

            _zapomen: function(namespace, identifier) {
                if (namespace === undefined) this._pamet = {};
                else delete this._pamet[namespace + '_' + identifier];
            },

            get: function(namespace, identifier) {
                const key = this._buildKey(namespace, identifier);
                const pametKlic = namespace + '_' + identifier;
                const pamatovat = this._PAMATOVAT[pametKlic] === true;
                let p = pamatovat ? this._pamet[pametKlic] : null;
                if (p && (p.key !== key || Date.now() > p.expires)) {
                    delete this._pamet[pametKlic];
                    p = null;
                }
                if (p && p.overeno) return p.data;

                const raw = localStorage.getItem(key);
                if (p) {
                    if (raw === p.raw) {
                        this._overeno(p);
                        return p.data;
                    }
                    delete this._pamet[pametKlic];
                }
                if (!raw) return null;
                try {
                    const payload = JSON.parse(raw);
                    if (payload && payload.expires) {
                        if (Date.now() > payload.expires) {
                            localStorage.removeItem(key);
                            return null;
                        }
                        if (pamatovat) {
                            const novy = { key: key, raw: raw, data: payload.data, expires: payload.expires, overeno: false };
                            this._pamet[pametKlic] = novy;
                            this._overeno(novy);
                        }
                        return payload.data;
                    }
                    return payload.data !== undefined ? payload.data : payload;
                } catch (e) {
                    return null;
                }
            },

            _overeno: function(p) {
                p.overeno = true;
                Promise.resolve().then(function() { p.overeno = false; });
            }
        },

        Races: {
            0:  { key: 'men',          cz: 'Lidé',         baseTurns: 8  },
            1:  { key: 'barbarians',   cz: 'Barbaři',      baseTurns: 7  },
            2:  { key: 'orcs',         cz: 'Skřeti',       baseTurns: 10 },
            3:  { key: 'uruks',        cz: 'Skuruti',      baseTurns: 9  },
            4:  { key: 'necromancers', cz: 'Nekromanti',   baseTurns: 8  },
            5:  { key: 'magi',         cz: 'Mágové',       baseTurns: 7  },
            6:  { key: 'elves',        cz: 'Elfové',       baseTurns: 7  },
            7:  { key: 'dark elves',   cz: 'Temní elfové', baseTurns: 6  },
            8:  { key: 'dwarves',      cz: 'Trpaslíci',    baseTurns: 6  },
            9:  { key: 'hobbits',      cz: 'Hobiti',       baseTurns: 11 },
            10: { key: 'ents',         cz: 'Enti',         baseTurns: 5  },

            byId:  function(id) { return this[id] || null; },
            byKey: function(key) {
                for (let id in this) {
                    if (typeof this[id] === 'object' && this[id].key === key) return { id: parseInt(id), ...this[id] };
                }
                return null;
            },
            byCz:  function(name) {
                if (!name) return null;
                name = name.toLowerCase();
                for (let id in this) {
                    if (typeof this[id] === 'object' && this[id].cz.toLowerCase() === name) return { id: parseInt(id), ...this[id] };
                }
                return null;
            }
        },

        UnitStats: {
            "men":          { 1: { attack: 1, defence: 5 }, 2: { attack: 7, defence: 3 }, 3: { attack: 4, defence: 4 } },
            "barbarians":   { 1: { attack: 4, defence: 3 }, 2: { attack: 9, defence: 3 }, 3: { attack: 5, defence: 4 } },
            "orcs":         { 1: { attack: 2, defence: 4 }, 2: { attack: 5, defence: 3 }, 3: { attack: 3, defence: 3 } },
            "uruks":        { 1: { attack: 3, defence: 3 }, 2: { attack: 7, defence: 1 }, 3: { attack: 5, defence: 3 } },
            "necromancers": { 1: { attack: 1, defence: 4 }, 2: { attack: 7, defence: 2 }, 3: { attack: 5, defence: 3 } },
            "magi":         { 1: { attack: 3, defence: 5 }, 2: { attack: 7, defence: 2 }, 3: { attack: 3, defence: 5 } },
            "elves":        { 1: { attack: 2, defence: 6 }, 2: { attack: 6, defence: 4 }, 3: { attack: 5, defence: 5 } },
            "dark elves":   { 1: { attack: 3, defence: 5 }, 2: { attack: 8, defence: 3 }, 3: { attack: 4, defence: 5 } },
            "dwarves":      { 1: { attack: 2, defence: 7 }, 2: { attack: 5, defence: 6 }, 3: { attack: 3, defence: 7 } },
            "hobbits":      { 1: { attack: 2, defence: 2 }, 2: { attack: 4, defence: 2 }, 3: { attack: 1, defence: 2 } },
            "ents":         { 1: { attack: 4, defence: 6 }, 2: { attack: 8, defence: 8 }, 3: { attack: 3, defence: 6 } }
        },

        UnitPrices: {
            "men":          [[30, 0], [90, 7],   [150, 20]],
            "barbarians":   [[40, 0], [100, 5],  [160, 20]],
            "orcs":         [[30, 0], [160, 8],  [100, 30]],
            "uruks":        [[50, 0], [130, 4],  [120, 30]],
            "necromancers": [[10, 0], [0, 15],   [150, 15]],
            "magi":         [[0, 5],  [0, 20],   [0, 15]],
            "elves":        [[25, 0], [60, 8],   [100, 15]],
            "dark elves":   [[30, 0], [50, 9],   [60, 10]],
            "dwarves":      [[10, 0], [40, 2],   [200, 2]],
            "hobbits":      [[22, 0], [100, 10], [100, 30]],
            "ents":         [[20, 0], [90, 0],   [200, 0]]
        },

        UnitWages: {
            "men":          [1, 5, 10],
            "barbarians":   [2, 4, 11],
            "orcs":         [2, 9, 14],
            "uruks":        [2, 5, 15],
            "necromancers": [1, 3, 10],
            "magi":         [1, 6, 7],
            "elves":        [1, 5, 9],
            "dark elves":   [1, 5, 10],
            "dwarves":      [1, 3, 9],
            "hobbits":      [3, 10, 17],
            "ents":         [0, 0, 0]
        },

        FortressMap: {
            'p2': { key: 'wooden_walls',     cz: 'Dřevěné hradby',  bonus: [1, 1.1]  },
            'p3': { key: 'small_fortress',   cz: 'Malá pevnost',    bonus: [1.1, 1.2] },
            'p4': { key: 'medium_fortress',  cz: 'Střední pevnost', bonus: [1.25, 1.5] },
            'p5': { key: 'large_fortress',   cz: 'Velká pevnost',   bonus: [1.5, 2]   }
        },

        TowerMap: {
            'm2': { key: 'shrine',        cz: 'Obřadní svatyně',       magAdd: 5,  magMul: 1   },
            'm3': { key: 'small_tower',   cz: 'Malá magická věž',      magAdd: 20, magMul: 1   },
            'm4': { key: 'medium_tower',  cz: 'Střední magická věž',   magAdd: 0,  magMul: 1.5 },
            'm5': { key: 'large_tower',   cz: 'Velká magická věž',     magAdd: 0,  magMul: 2.0 },
            'm6': { key: 'defense_tower', cz: 'Obranná magická věž',   magAdd: 50, magMul: 1   },
            'm7': { key: 'temple',        cz: 'Chrám',                 magAdd: 0,  magMul: 4.0 }
        },

        parseHerniCas: function(raw) {
            const m = String(raw == null ? '' : raw).match(
                /^\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?\s*$/);
            if (!m) return NaN;
            const d = new Date(+m[3], +m[2] - 1, +m[1],
                               +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));

            return (d.getFullYear() === +m[3] && d.getMonth() === (+m[2] - 1)
                    && d.getDate() === +m[1]) ? d.getTime() : NaN;
        },

        _extractImgSuffix: function(imgStr) {
            if (!imgStr) return null;
            const match = imgStr.match(/([vpm]\d+)\.gif/i);
            return match ? match[1] : null;
        },

        parseFortress: function(imgPevnost) {
            const suffix = this._extractImgSuffix(imgPevnost);
            return suffix ? (this.FortressMap[suffix] || null) : null;
        },

        parseTower: function(imgVez) {
            const suffix = this._extractImgSuffix(imgVez);
            return suffix ? (this.TowerMap[suffix] || null) : null;
        },

        MapAPI: {
            _lastFetchTime: 0,
            _MIN_INTERVAL_MS: 120000,
            _RATE_LIMIT_MS: 6000,

            _nahrazovani: null,

            fetch: async function(area, force) {
                const now = Date.now();
                const cached = window.DarkElfUtils.Cache.get('api', 'map_json');

                if (!this._patriPrihlasenemu(cached)) {
                    return this._nahradCizi(area);
                }

                if (!force && cached && cached._fetchedAt && !this._jeNovySnimek(cached, now)) {
                    return cached;
                }

                if ((now - this._lastFetchTime) < this._RATE_LIMIT_MS) {
                    console.warn('DarkElfUtils.MapAPI: Rate limit, vracím cache');
                    return cached || null;
                }

                const vysledek = await this._stahni(area);
                return vysledek.data || cached || null;
            },

            getCountry: function(countryId) {
                const cached = window.DarkElfUtils.Cache.get('api', 'map_json');
                if (!cached || !Array.isArray(cached.zeme)) return null;
                return this._podleId(cached.zeme).get(parseInt(countryId, 10)) || null;
            },

            _indexy: new WeakMap(),
            _podleId: function(pole) {
                let idx = this._indexy.get(pole);
                if (!idx) {
                    idx = new Map();
                    pole.forEach(function(x) { if (x && !idx.has(x.id)) idx.set(x.id, x); });
                    this._indexy.set(pole, idx);
                }
                return idx;
            },

            getHeader: function() {
                const cached = window.DarkElfUtils.Cache.get('api', 'map_json');
                return cached ? cached.hlavicka : null;
            },

            getPrivate: function(countryId) {
                const country = this.getCountry(countryId);
                return country ? country.private : null;
            },

            getRace: function(countryId) {
                const country = this.getCountry(countryId);
                if (!country) return null;
                return window.DarkElfUtils.Races.byId(country.id_rasa);
            },

            getMyRace: function() {
                const cached = window.DarkElfUtils.Cache.get('api', 'map_json');
                const hlavicka = cached && cached.hlavicka;
                if (!hlavicka || !Array.isArray(cached.zeme)) return null;

                if (!this._patriPrihlasenemu(cached)) return null;

                const mojeId = String(hlavicka.id_hrace == null ? '' : hlavicka.id_hrace);
                const mojeJmeno = hlavicka.hrac || null;

                for (const z of cached.zeme) {
                    const sedi = (mojeId && String(z.id_hrac) === mojeId)
                        || (!mojeId && mojeJmeno && z.hrac === mojeJmeno);
                    if (sedi && z.id_rasa != null) {
                        return window.DarkElfUtils.Races.byId(z.id_rasa);
                    }
                }
                return null;
            },

            getMe: function() {
                const cached = window.DarkElfUtils.Cache.get('api', 'map_json');
                const stav = this._stavSnimku(cached);
                if (stav !== 'ok' && stav !== 'neznamo') return null;
                const h = cached.hlavicka;
                if (h.id_hrace == null && !h.hrac) return null;
                return {
                    id: h.id_hrace == null ? null : String(h.id_hrace),
                    jmeno: h.hrac || null,
                    id_aliance: h.id_aliance == null ? null : parseInt(h.id_aliance, 10),
                    overeno: stav === 'ok'
                };
            },

            getFortress: function(countryId) {
                const country = this.getCountry(countryId);
                if (!country) return null;
                return window.DarkElfUtils.parseFortress(country.img_pevnost);
            },

            getTower: function(countryId) {
                const country = this.getCountry(countryId);
                if (!country) return null;
                return window.DarkElfUtils.parseTower(country.img_vez);
            },

            _jeNovySnimek: function(cached, now) {
                if ((now - cached._fetchedAt) >= this._MIN_INTERVAL_MS) return true;
                const raw = cached.hlavicka && cached.hlavicka.cache_next_refresh;
                const t = window.DarkElfUtils.parseHerniCas(raw);
                return Number.isFinite(t) ? (now >= t) : false;
            },

            isStale: function() {
                const cached = window.DarkElfUtils.Cache.get('api', 'map_json');
                if (!cached || !cached._fetchedAt) return true;
                if (!this._patriPrihlasenemu(cached)) return true;
                return this._jeNovySnimek(cached, Date.now());
            },

            _patriPrihlasenemu: function(snimek) {
                const stav = this._stavSnimku(snimek);
                return stav !== 'cizi' && stav !== 'predVstupem';
            },

            _stavSnimku: function(snimek) {
                const h = snimek && snimek.hlavicka;
                if (!h) return 'zadny';
                const P = window.DarkElfUtils.Prihlaseni;
                const p = P ? P.precti() : null;
                if (!p) return 'neznamo';
                const kdy = snimek._fetchedAt || 0;
                const idSnimku = String(h.id_hrace == null ? '' : h.id_hrace);
                if (p.id) {
                    if (idSnimku === p.id) return 'ok';
                    return kdy < (p.ts || p.tsId || 0) ? 'cizi' : 'ok';
                }
                if (p.ciziId && idSnimku === p.ciziId && kdy < (p.ts || p.tsCizi || 0)) return 'cizi';
                if (p.ts) return kdy < p.ts ? 'predVstupem' : 'ok';
                return 'neznamo';
            },

            _stahni: async function(area) {
                const now = Date.now();
                const url = area != null ? `/map_export_json.asp?area=${area}` : '/map_export_json.asp';
                window.DarkElfUtils.Net.start(url);
                const konecMereni = window.DarkElfUtils.Mereni.usek('fetch ' + url);
                try {
                    const resp = await fetch(url, { credentials: 'include' });
                    const data = await resp.json();

                    if (data.error) {
                        console.warn('DarkElfUtils.MapAPI:', data.error, 'retry_after:', data.retry_after);
                        return { chyba: data.error, retryAfter: data.retry_after };
                    }

                    data._fetchedAt = now;
                    this._lastFetchTime = now;

                    if (data.hlavicka && data.hlavicka.liga != null && data.hlavicka.liga !== '') {
                        localStorage.setItem('de_league_api', String(data.hlavicka.liga));
                    }

                    window.DarkElfUtils.Cache.set('api', 'map_json', data);
                    return { data: data };
                } catch(e) {
                    console.error('DarkElfUtils.MapAPI.fetch:', e);
                    return { vyjimka: e };
                } finally {
                    konecMereni();
                    window.DarkElfUtils.Net.end();
                }
            },

            _nahradCizi: function(area) {
                return window.DarkElfUtils.Prihlaseni._nahradSnimek(this, 'map_json', () => this._stahni(area));
            }
        },

        TreatiesAPI: {
            _lastFetchTime: 0,
            _MIN_INTERVAL_MS: 120000,
            _RATE_LIMIT_MS: 6000,

            TreatyTypes: {
                1: { cz: 'Vojenská',      key: 'military' },
                2: { cz: 'Magická',       key: 'magic' },
                3: { cz: 'Obchodní',      key: 'trade' },
                4: { cz: 'Volný průchod', key: 'passage' },
                5: { cz: 'Zrušena',       key: 'cancelled' },
                6: { cz: 'Válka',         key: 'war' },
                7: { cz: 'Mír',           key: 'peace' }
            },
            TREATY_MILITARY: 1,
            TREATY_PASSAGE: 4,
            TREATY_WAR: 6,

            _nahrazovani: null,

            fetch: async function(force) {
                const now = Date.now();
                const cached = window.DarkElfUtils.Cache.get('api', 'treaties_json');

                if (!this._patriPrihlasenemu(cached)) {
                    return window.DarkElfUtils.Prihlaseni._nahradSnimek(this, 'treaties_json', () => this._stahni());
                }

                if (!force && cached && cached._fetchedAt && (now - cached._fetchedAt) < this._MIN_INTERVAL_MS) {
                    return cached;
                }

                if ((now - this._lastFetchTime) < this._RATE_LIMIT_MS) {
                    console.warn('DarkElfUtils.TreatiesAPI: Rate limit, vracím cache');
                    return cached || null;
                }

                const vysledek = await this._stahni();
                return vysledek.data || cached || null;
            },

            _stahni: async function() {
                const now = Date.now();
                window.DarkElfUtils.Net.start('/smlouvy_export_json.asp');
                const konecMereni = window.DarkElfUtils.Mereni.usek('fetch /smlouvy_export_json.asp');
                try {
                    const resp = await fetch('/smlouvy_export_json.asp', { credentials: 'include' });
                    const data = await resp.json();

                    if (data.error) {
                        console.warn('DarkElfUtils.TreatiesAPI:', data.error, 'retry_after:', data.retry_after);
                        return { chyba: data.error, retryAfter: data.retry_after };
                    }

                    data._fetchedAt = now;
                    this._lastFetchTime = now;
                    window.DarkElfUtils.Cache.set('api', 'treaties_json', data);
                    return { data: data };
                } catch(e) {
                    console.error('DarkElfUtils.TreatiesAPI.fetch:', e);
                    return { vyjimka: e };
                } finally {
                    konecMereni();
                    window.DarkElfUtils.Net.end();
                }
            },

            _patriPrihlasenemu: function(snimek) {
                return window.DarkElfUtils.MapAPI._patriPrihlasenemu(snimek);
            },

            getCountry: function(countryId) {
                const cached = window.DarkElfUtils.Cache.get('api', 'treaties_json');
                if (!cached || !Array.isArray(cached.smlouvy)) return null;
                return window.DarkElfUtils.MapAPI._podleId(cached.smlouvy).get(parseInt(countryId, 10)) || null;
            },

            getHeader: function() {
                const cached = window.DarkElfUtils.Cache.get('api', 'treaties_json');
                return cached ? cached.hlavicka : null;
            },

            getNeighbors: function(countryId) {
                const entry = this.getCountry(countryId);
                if (!entry) return [];
                const neighbors = [];
                for (let i = 1; i <= 10; i++) {
                    const val = entry['s' + i];
                    if (val != null) neighbors.push(val);
                }
                return neighbors;
            },

            getExpiring: function(countryId) {
                const out = new Map();

                if (!this._patriPrihlasenemu(window.DarkElfUtils.Cache.get('api', 'treaties_json'))) return out;
                const entry = this.getCountry(countryId);
                if (!entry || !entry.private) return out;

                for (let i = 1; i <= 10; i++) {
                    const neighborId = entry['s' + i];
                    if (neighborId == null) continue;
                    const expiring = entry.private['d' + i];
                    if (expiring == null || expiring === 0) continue;
                    if (expiring === entry.private['sm' + i]) continue;
                    out.set(neighborId, expiring);
                }
                return out;
            },

            getMilitaryAllianceDefence: function(countryId) {
                if (!this._patriPrihlasenemu(window.DarkElfUtils.Cache.get('api', 'treaties_json'))) return 0;
                const entry = this.getCountry(countryId);
                if (!entry || !entry.private) return 0;

                let totalPower = 0;
                for (let i = 1; i <= 10; i++) {
                    const treatyType = entry.private['sm' + i];
                    const neighborId = entry['s' + i];

                    if (treatyType === window.DarkElfUtils.TreatiesAPI.TREATY_MILITARY && neighborId != null) {

                        const ally = window.DarkElfUtils.MapAPI.getCountry(neighborId);
                        if (ally) {
                            totalPower += ally.land_power || 0;
                        }
                    }
                }
                return totalPower;
            },

            isStale: function() {
                const cached = window.DarkElfUtils.Cache.get('api', 'treaties_json');
                if (!cached || !cached._fetchedAt) return true;
                if (!this._patriPrihlasenemu(cached)) return true;
                return (Date.now() - cached._fetchedAt) >= this._MIN_INTERVAL_MS;
            }
        }
    };

    window.DarkElfUtils.AllianceAPI = {

        DONOR_IDS: [6, 7, 8, 10],

        DISCOUNT_CATS: {
            spells:   { native: 6,  base: 20, capNative: 40, capOther: 30 },
            towers:   { native: 7,  base: 10, capNative: 30, capOther: 20 },
            fortify:  { native: 8,  base: 20, capNative: 40, capOther: 30 },
            timewarp: { native: 10, base: 20, capNative: 40, capOther: 30 }
        },

        _registryKey: function() {
            return 'de_alliance_races_' + (window.DarkElfUtils.getLeague() || 'ALL');
        },
        _getRegistry: function() {
            try { return JSON.parse(localStorage.getItem(this._registryKey())) || {}; }
            catch(e) { return {}; }
        },
        _registryDayKey: function() {
            return this._registryKey() + '_den';
        },

        _updateRegistry: function(zeme, den) {
            if (!Array.isArray(zeme)) return;
            let reg = this._getRegistry();

            den = parseInt(den, 10);
            if (Number.isInteger(den)) {
                const prev = parseInt(localStorage.getItem(this._registryDayKey()), 10);
                if (Number.isInteger(prev) && den < prev) {
                    reg = {};
                    try { localStorage.removeItem(this._registryKey()); } catch(e) {}
                }
                try { localStorage.setItem(this._registryDayKey(), String(den)); } catch(e) {}
            }

            let changed = false;
            zeme.forEach(z => {
                const name = z.hrac;
                const idRasa = parseInt(z.id_rasa, 10);
                if (name && Number.isInteger(idRasa) && reg[name] !== idRasa) {
                    reg[name] = idRasa; changed = true;
                }
            });
            if (changed) {
                try { localStorage.setItem(this._registryKey(), JSON.stringify(reg)); } catch(e) {}
            }
        },

        _fetchRoster: async function(force) {
            if (!force) {
                const c = window.DarkElfUtils.Cache.get('api', 'alliance_roster');
                if (c) return c;
            }
            try {
                const doc = await window.DarkElfUtils.fetchPage('/aliance.asp');
                if (!doc) return window.DarkElfUtils.Cache.get('api', 'alliance_roster') || null;
                const names = [];
                doc.querySelectorAll('#tab_players_list tr').forEach(row => {
                    const a = row.querySelector('th a[target="mail"]');
                    if (!a) return;
                    const n = (a.textContent || '').replace(/\s+/g, ' ').trim();
                    if (n) names.push(n);
                });
                if (names.length === 0) return window.DarkElfUtils.Cache.get('api', 'alliance_roster') || null;
                window.DarkElfUtils.Cache.set('api', 'alliance_roster', names);
                return names;
            } catch(e) {
                console.warn('DarkElfUtils.AllianceAPI._fetchRoster:', e.message);
                return window.DarkElfUtils.Cache.get('api', 'alliance_roster') || null;
            }
        },
        _getRoster: function() {
            return window.DarkElfUtils.Cache.get('api', 'alliance_roster');
        },

        fetch: async function(force) {
            const map = await window.DarkElfUtils.MapAPI.fetch(null, force);
            if (map && map.zeme) this._updateRegistry(map.zeme, map.hlavicka && map.hlavicka.den);
            await this._fetchRoster(force);
            return this.getMembers();
        },

        getMembers: function() {
            const header = window.DarkElfUtils.MapAPI.getHeader();
            const cached = window.DarkElfUtils.Cache.get('api', 'map_json');
            if (!header || !cached || !cached.zeme) return [];

            if (!window.DarkElfUtils.MapAPI._patriPrihlasenemu(cached)) return [];
            const myAli = parseInt(header.id_aliance, 10);
            if (!myAli) return [];

            const byName = {};

            const jinde = new Set();

            cached.zeme.forEach(z => {
                if (parseInt(z.id_aliance, 10) !== myAli) { if (z.hrac) jinde.add(z.hrac); return; }
                const name = z.hrac;
                const idRasa = parseInt(z.id_rasa, 10);
                if (!name || !Number.isInteger(idRasa)) return;
                byName[name] = {
                    hrac: name,
                    id_rasa: idRasa,
                    race: window.DarkElfUtils.Races.byId(idRasa),
                    landless: false
                };
            });

            const roster = this._getRoster();
            if (Array.isArray(roster)) {
                const registry = this._getRegistry();
                roster.forEach(name => {
                    if (byName[name]) return;
                    if (jinde.has(name)) return;
                    const idRasa = registry[name];
                    if (!Number.isInteger(idRasa)) return;
                    byName[name] = {
                        hrac: name,
                        id_rasa: idRasa,
                        race: window.DarkElfUtils.Races.byId(idRasa),
                        landless: true
                    };
                });
            }
            return Object.values(byName);
        },

        getRaceCounts: function() {
            const members = this.getMembers();
            const byId = {};
            let donorTotal = 0, malokoloveCount = 0;
            members.forEach(m => {
                byId[m.id_rasa] = (byId[m.id_rasa] || 0) + 1;
                if (this.DONOR_IDS.includes(m.id_rasa)) donorTotal++;
                if (m.race && m.race.baseTurns <= 7) malokoloveCount++;
            });
            return { byId, donorTotal, malokoloveCount, total: members.length };
        },

        getDiscount: function(raceId, catKey) {
            const cat = this.DISCOUNT_CATS[catKey];
            if (!cat) { console.warn('DarkElfUtils.AllianceAPI.getDiscount: neznámá kategorie', catKey); return 0; }

            raceId = parseInt(raceId, 10);
            const race = window.DarkElfUtils.Races.byId(raceId);
            if (!race || race.baseTurns > 7) return 0;

            const counts = this.getRaceCounts();
            if ((counts.byId[cat.native] || 0) === 0) return 0;

            const isDonor  = this.DONOR_IDS.includes(raceId);
            const isNative = raceId === cat.native;
            const bonus = (counts.donorTotal - (isDonor ? 1 : 0)) * 5;
            const base  = isNative ? cat.base : 0;
            const cap   = isNative ? cat.capNative : cat.capOther;
            return Math.min(base + bonus, cap);
        },

        isStale: function() {
            return window.DarkElfUtils.MapAPI.isStale();
        }
    };

    window.DarkElfUtils.RoundsAPI = {
        _LS_KEY: 'de_rounds_remaining',

        save: function() {
            const el = document.getElementById('i3');
            if (!el) return null;
            const text = (el.innerHTML || el.textContent || '').replace(/&nbsp;/ig, '').replace(/\s+/g, '');
            const match = text.match(/(\d+)\/(\d+)/);
            if (!match) return null;
            const remaining = parseInt(match[2], 10) - parseInt(match[1], 10);
            localStorage.setItem(this._LS_KEY, remaining);
            return remaining;
        },

        get: function() {
            try {
                if (window.parent && window.parent.frames) {
                    for (let i = 0; i < window.parent.frames.length; i++) {
                        try {
                            const doc = window.parent.frames[i].document;
                            const el = doc && doc.getElementById('i3');
                            if (!el) continue;
                            const text = (el.innerHTML || el.textContent || '').replace(/&nbsp;/ig, '').replace(/\s+/g, '');
                            const match = text.match(/(\d+)\/(\d+)/);
                            if (match) return parseInt(match[2], 10) - parseInt(match[1], 10);
                        } catch(e) {}
                    }
                }
            } catch(e) {}
            const saved = localStorage.getItem(this._LS_KEY);
            return saved !== null ? parseInt(saved, 10) : null;
        }
    };

    window.DarkElfUtils.Prihlaseni = {
        _KLIC: 'de_prihlaseni',

        precti: function() {
            try { return JSON.parse(localStorage.getItem(this._KLIC)) || null; }
            catch (e) { return null; }
        },

        _zapis: function(stav) {
            try { localStorage.setItem(this._KLIC, JSON.stringify(stav)); }
            catch (e) { return; }
            this._ohlas(stav);
        },

        _ohlas: function(stav) {

            window.DarkElfUtils.Cache._zapomen();
            try { window.dispatchEvent(new CustomEvent('de-prihlaseni', { detail: stav || this.precti() })); }
            catch (e) {  }
        },

        vstupDoHry: function() {
            this._zapis({ ts: Date.now() });
        },

        ohlasHrace: function(id, zdroj) {
            if (id == null || id === '') return;
            id = String(id);
            const p = this.precti() || {};
            if (p.id !== id) {
                this._zapis({ ts: p.ts, id: id, tsId: Date.now(), zdroj: zdroj });
            }
            this._nahradJeCizi();
        },

        ohlasCiziSnimek: function(ciziId, zdroj) {
            const p = this.precti() || {};
            if (p.id) return;
            ciziId = String(ciziId);
            if (p.ciziId !== ciziId) {
                this._zapis(Object.assign({}, p, { ciziId: ciziId, tsCizi: Date.now(), zdroj: zdroj }));
            }
            this._nahradJeCizi();
        },

        _nahradJeCizi: function() {
            const M = window.DarkElfUtils.MapAPI;
            if (M._stavSnimku(window.DarkElfUtils.Cache.get('api', 'map_json')) === 'cizi') {
                M.fetch().catch(function() {  });
            }

        },

        _nahradSnimek: function(api, klic, stahni) {
            if (api._nahrazovani) return api._nahrazovani;
            const cekej = (ms) => new Promise(r => setTimeout(r, ms));
            const POKUSU = 3;
            api._nahrazovani = (async () => {
                try {
                    for (let pokus = 1; pokus <= POKUSU; pokus++) {
                        const zbyva = api._RATE_LIMIT_MS - (Date.now() - api._lastFetchTime);
                        if (zbyva > 0) await cekej(zbyva);

                        const cached = window.DarkElfUtils.Cache.get('api', klic);
                        if (cached && api._patriPrihlasenemu(cached)) return cached;

                        const v = await stahni();
                        if (v.data) return v.data;
                        if (!v.chyba) break;
                        if (pokus < POKUSU) {
                            const s = Number(v.retryAfter);
                            await cekej((Number.isFinite(s) && s > 0 ? s : 1) * 1000 + Math.random() * 500);
                        }
                    }
                    console.warn('DarkElfUtils: snímek ' + klic + ' předchozího hráče se nepodařilo nahradit, vracím null');
                    return null;
                } finally {
                    api._nahrazovani = null;
                }
            })();
            return api._nahrazovani;
        },

        mojeZemNaMape: function(doc) {
            const lands = (doc || document).querySelectorAll('.land[data-id_player]');
            for (const land of lands) {
                const img = land.querySelector('img[src*="images/v/"]');
                if (img && /\/v\/\d+a\.gif$/i.test(img.getAttribute('src') || '')) {
                    const hrac = land.getAttribute('data-id_player');
                    if (hrac) return { id: parseInt(land.getAttribute('data-id'), 10), hrac: hrac };
                }
            }
            return null;
        },

        zemeZCentraly: function(doc) {
            const ids = [];
            (doc || document).querySelectorAll('td.pen').forEach(function(td) {
                const tr = td.closest('tr');
                const a = tr && tr.querySelector('a[href*="e.asp?id="]');
                const m = a && (a.getAttribute('href') || '').match(/e\.asp\?id=(\d+)/);
                if (m) ids.push(parseInt(m[1], 10));
            });
            return ids;
        },

        _overCentralu: function(doc) {
            const ids = this.zemeZCentraly(doc);
            const snimek = window.DarkElfUtils.Cache.get('api', 'map_json');
            if (!ids.length || !snimek || !snimek.hlavicka || !Array.isArray(snimek.zeme)) return;
            const idSnimku = String(snimek.hlavicka.id_hrace == null ? '' : snimek.hlavicka.id_hrace);
            if (!idSnimku) return;
            let vSnimku = 0, sedi = 0;
            ids.forEach(function(id) {
                const z = snimek.zeme.find(function(x) { return x.id === id; });
                if (!z) return;
                vSnimku++;
                if (String(z.id_hrac) === idSnimku) sedi++;
            });
            if (!vSnimku) return;
            if (sedi * 2 > vSnimku) this.ohlasHrace(idSnimku, 'centrala');
            else if (sedi === 0) this.ohlasCiziSnimek(idSnimku, 'centrala');

        },

        _priNacteni: function() {
            const cesta = (window.location.pathname || '').toLowerCase();
            if (cesta === '/world.htm') { this.vstupDoHry(); return; }

            const self = this;
            window.addEventListener('storage', function(e) {
                if (e.key === self._KLIC) self._ohlas();
            });

            const moje = this.mojeZemNaMape(document);
            if (moje) this.ohlasHrace(moje.hrac, 'mapa');
            else if (cesta === '/centrala.asp') this._overCentralu(document);
        }
    };

    window.DarkElfUtils.Mereni = {
        KLIC: 'de_mereni',
        KLIC_LOG: 'de_mereni_log',
        MAX_RADKU: 300,
        _on: null,
        _zaznamy: [],
        _timer: null,

        zapnuto: function() {
            if (this._on === null) {
                try { this._on = (localStorage.getItem(this.KLIC) === '1'); }
                catch (e) { this._on = false; }
            }
            return this._on;
        },

        usek: function(nazev) {
            if (!this.zapnuto()) return function() {};
            const t0 = performance.now();
            const self = this;
            return function() { self._pridej(nazev, performance.now() - t0); };
        },

        _pridej: function(nazev, ms) {
            this._zaznamy.push({ nazev: nazev, ms: Math.round(ms) });

            if (this._timer) clearTimeout(this._timer);
            this._timer = setTimeout(this.vypis.bind(this), 2000);
        },

        _kde: function() {
            try { return (location.pathname.split('/').pop() || 'index') + location.search; }
            catch (e) { return '?'; }
        },

        vypis: function() {
            this._timer = null;
            if (!this._zaznamy.length) return;
            let celkem = 0;
            this._zaznamy.forEach(z => { celkem += z.ms; });
            const hlavicka = '[DE měření] ' + this._kde() + ' — součet úseků ' + celkem + ' ms';
            const radky = this._zaznamy.map(z => '    ' + String(z.ms).padStart(6) + ' ms  ' + z.nazev);
            console.log([hlavicka].concat(radky).join('\n'));
            try {
                const cas = new Date().toLocaleTimeString('cs-CZ');
                const stary = (localStorage.getItem(this.KLIC_LOG) || '').split('\n').filter(Boolean);
                const nove = stary.concat([cas + ' ' + hlavicka]).concat(radky);
                localStorage.setItem(this.KLIC_LOG, nove.slice(-this.MAX_RADKU).join('\n'));
            } catch (e) {  }
            this._zaznamy = [];
        }
    };

    window.DarkElfUtils.Net = {
        _count: 0,
        _hideTimer: null,

        _el: function() {
            if (!document.body) return null;
            let el = document.getElementById('de-net-indicator');
            if (!el) {
                el = document.createElement('div');
                el.id = 'de-net-indicator';

                el.style.cssText = 'position:fixed;right:6px;bottom:6px;left:auto;top:auto;width:auto;height:auto;z-index:2147483647;'
                    + 'background:rgba(20,10,0,0.92);border:1px solid #b8860b;border-radius:4px;'
                    + 'color:#ffcc44;font:bold 11px sans-serif;padding:4px 8px;pointer-events:none;'
                    + 'box-shadow:0 2px 8px rgba(0,0,0,0.6);white-space:nowrap;display:none;';
                document.body.appendChild(el);
            }
            return el;
        },

        start: function(label) {
            this._count++;
            if (this._hideTimer) { clearTimeout(this._hideTimer); this._hideTimer = null; }
            const el = this._el();
            if (!el) return;
            el.textContent = '⏳ Načítám data…' + (this._count > 1 ? ' (' + this._count + ')' : '');
            el.title = 'Skript stahuje herní data. Počkej s klikáním na akce v zemích.'
                + (label ? '\n' + label : '');
            el.style.display = 'block';
        },

        end: function() {
            this._count = Math.max(0, this._count - 1);
            const el = this._el();
            if (!el) return;
            if (this._count > 0) {
                el.textContent = '⏳ Načítám data…' + (this._count > 1 ? ' (' + this._count + ')' : '');
                return;
            }

            this._hideTimer = setTimeout(() => {
                if (this._count === 0) el.style.display = 'none';
            }, 250);
        }
    };

    window.DarkElfUtils.RoundGuard = {
        _LS_KEY: 'de_round_guard',
        _TTL_MS: 6 * 60 * 60 * 1000,

        _league: function() {
            try { return window.DarkElfUtils.getLeague() || 'ALL'; } catch(e) { return 'ALL'; }
        },

        _currentDay: function() {
            try {
                const h = window.DarkElfUtils.MapAPI.getHeader();
                return h && h.den != null ? parseInt(h.den, 10) : null;
            } catch(e) { return null; }
        },

        _readAll: function() {
            try { return JSON.parse(localStorage.getItem(this._LS_KEY)) || {}; }
            catch(e) { return {}; }
        },

        _writeAll: function(obj) {
            try { localStorage.setItem(this._LS_KEY, JSON.stringify(obj)); } catch(e) {}
        },

        set: function(key, opts) {
            if (!key) return;
            opts = opts || {};
            const all = this._readAll();
            const lg = this._league();
            if (!all[lg]) all[lg] = {};
            all[lg][key] = {
                label: opts.label || key,
                level: opts.level || 'warn',
                message: opts.message || '',
                verify: opts.verify || null,
                day: this._currentDay(),
                ts: Date.now()
            };
            this._writeAll(all);
        },

        clear: function(key) {
            const all = this._readAll();
            const lg = this._league();
            if (all[lg] && all[lg][key]) {
                delete all[lg][key];
                if (Object.keys(all[lg]).length === 0) delete all[lg];
                this._writeAll(all);
            }
        },

        list: function() {
            const all = this._readAll();
            const lg = this._league();
            const bucket = all[lg];
            if (!bucket) return [];
            const day = this._currentDay();
            const now = Date.now();
            const out = [];
            let changed = false;
            for (const key in bucket) {
                const rec = bucket[key];
                const staleDay = (day != null && rec.day != null && rec.day !== day);
                const staleTtl = (rec.ts != null && (now - rec.ts) > this._TTL_MS);
                if (staleDay || staleTtl) { delete bucket[key]; changed = true; continue; }
                out.push(Object.assign({ key: key }, rec));
            }
            if (changed) {
                if (Object.keys(bucket).length === 0) delete all[lg];
                this._writeAll(all);
            }
            return out;
        },

        check: function() {
            const recs = this.list();
            if (recs.length === 0) return null;
            const hasBlock = recs.some(r => r.level === 'block');
            const labels = recs.map(r => r.label);
            const messages = recs.map(r => r.message).filter(Boolean);
            return {
                level: hasBlock ? 'block' : 'warn',
                labels: labels,
                text: labels.map(l => l + '!').join(' '),
                message: messages.join(' ')
            };
        },

        checkFresh: async function() {
            const recs = this.list().filter(r => r.verify && r.verify.kind === 'volneDomy');
            if (recs.length) {
                let stav = null;
                try {
                    stav = this._volneDomy(await window.DarkElfUtils.fetchPage(window.DarkElfUtils.AutoDomyAPI.URL));
                } catch (e) {
                    console.debug('[RoundGuard] ověření domů selhalo', e && e.message);
                }
                if (stav && stav.size) {
                    recs.forEach(r => {
                        const zbyva = {};
                        const jmena = [];
                        for (const id in (r.verify.lands || {})) {
                            const l = r.verify.lands[id];
                            const z = stav.get(parseInt(id, 10));
                            const potreba = z && z.pribude != null ? z.pribude : l.need;
                            if (z && z.volne >= potreba) continue;
                            zbyva[id] = z ? { name: l.name, need: potreba } : l;
                            jmena.push(l.name || ('#' + id));
                        }
                        if (!jmena.length) {
                            this.clear(r.key);
                        } else {
                            this.set(r.key, {
                                label: r.label, level: r.level,
                                message: jmena.length + ' z.: přírůstek > volné domy (dokup domů: ' + jmena.join(', ') + ')',
                                verify: { kind: 'volneDomy', lands: zbyva }
                            });
                        }
                    });
                }
            }
            return this.check();
        },

        _volneDomy: function(doc) {
            const out = new Map();
            const zeme = window.DarkElfUtils.AutoDomyAPI.parse(doc);
            Object.keys(zeme).forEach(id => {
                const z = zeme[id];
                if (z.volne != null) out.set(parseInt(id, 10), { volne: z.volne, pribude: z.pribude });
            });
            return out;
        }
    };

    window.DarkElfUtils.AutoDomyAPI = {
        URL: '/auto_domy.asp',

        parse: function(doc) {
            const out = {};
            if (!doc || !doc.querySelectorAll) return out;
            const ted = Date.now();
            doc.querySelectorAll('form[name="form_domy"] table tr').forEach(tr => {
                const a = tr.querySelector('a[href^="e.asp?id="]');
                const m = a && (a.getAttribute('href') || '').match(/id=(\d+)/);
                if (!m) return;
                const id = parseInt(m[1], 10);
                const rec = { id: id, name: (a.textContent || '').trim(),
                              domu: null, volne: null, obyvatel: null, pribude: null,
                              war1: null, war2: null, war3: null, at: ted };

                for (let t = 1; t <= 3; t++) {
                    const odkaz = tr.querySelector('a[href*="a.asp?f=' + t + '"]');
                    if (!odkaz) continue;
                    const n = (odkaz.textContent || '').match(/\d+/g);
                    rec['war' + t] = n ? n.reduce((s, x) => s + parseInt(x, 10), 0) : 0;
                }

                const plus = tr.querySelector('span[style*="color:#33AA33"]');
                const pm = plus && (plus.textContent || '').match(/\+\s*(\d+)/);
                if (pm) rec.pribude = parseInt(pm[1], 10);

                const hSpan = doc.getElementById('es' + id + 'h');
                if (hSpan) {
                    const dv = parseInt((hSpan.textContent || '').replace(/\D/g, ''), 10);
                    if (!isNaN(dv)) rec.domu = dv;
                    const bunka = hSpan.closest('td');
                    if (bunka) {
                        const vm = (bunka.textContent || '').match(/\((\d+)\)/);
                        if (vm) rec.volne = parseInt(vm[1], 10);
                        const vedle = bunka.nextElementSibling;
                        const om = vedle && (vedle.textContent || '').match(/\d+/);
                        if (om) rec.obyvatel = parseInt(om[0], 10);
                    }
                }
                out[id] = rec;
            });
            return out;
        },

        fetch: async function() {
            let doc = null;
            try { doc = await window.DarkElfUtils.fetchPage(this.URL); }
            catch (e) { console.warn('DarkElfUtils.AutoDomyAPI.fetch:', e && e.message); return null; }
            return doc ? this.parse(doc) : null;
        }
    };

    window.DarkElfUtils.Growth = {
        RESERVE_ENTI: 0.1,
        RESERVE_DEFAULT: 0.2,

        oneTurn: function(P, rate, granary, grove) {
            let g = Math.floor(P / 10) + 2;
            if (granary) g += 4;
            if (grove) g += 2;
            return Math.floor(g * rate / 2);
        },

        project: function(inhab, rate, granaryFromTurn, grove, turns, free) {
            let sim = inhab;
            const capped = (free != null);
            for (let i = 1; i <= turns; i++) {
                if (capped && free <= 0) break;
                let g = this.oneTurn(sim, rate, i >= granaryFromTurn, grove);
                if (capped) { if (g > free) g = free; free -= g; }
                sim += g;
            }
            return sim;
        },

        reserveForRace: function(race) {
            const enti = (typeof race === 'string')
                ? (race === 'Enti')
                : !!(race && (race.key === 'ents' || race.cz === 'Enti'));
            return enti ? this.RESERVE_ENTI : this.RESERVE_DEFAULT;
        },

        maxVerb: function(projInhab, houses, buy, race) {
            return Math.max(0, Math.floor(projInhab - this.reserveForRace(race) * (houses + buy)));
        },

        housePrice: function(currentHouses, buy, weather) {
            let total = 0;
            for (let c = 0; c < buy; c++) {
                total += Math.floor((60 + Math.pow((currentHouses + 1 + c) / 9, 2)) * weather * 100 / 10000);
            }
            return total;
        }
    };

    function spocitejUtok(t1, t2, t3, o) {
        const a = o.utoky;
        let utok = (t1 * a[0]) + (t2 * a[1]) + (t3 * a[2]);
        utok = Math.floor(utok * ((100 + o.heroPct) / 100));
        utok += o.heroAbs;
        if (o.modlitebna && utok >= 100) utok += 30;
        if (o.katapult && utok >= 200) utok += 60;
        const koef = 1 + (o.cesty ? 0.05 : 0) + (o.arena ? 0.10 : 0);
        utok = Math.floor(utok * koef);
        if (o.postih) utok = Math.round(utok * 0.7);
        if (o.knight) utok = utok * 1.1;
        return Math.floor(utok);
    }

    window.DarkElfUtils.Utok = {
        sila: function(pocty, o) { return spocitejUtok(pocty[0], pocty[1], pocty[2], o); }
    };

    window.DarkElfUtils.NeutralAPI = {
        SESTKA_SILA: 6,
        SESTKA_OBRANA: 5,
        MAG_SILA: 8,
        MAG_OBRANA: 4,

        DOMU_MIN: 48,

        OBYV_ZAKLAD: 10,

        STROP_SESTEK: 6,
        STROP_MAGU: 2,

        jeNeutralka: function(z) {
            return !!z && !z.hrac && z.min_utok != null && z.land_power > 0;
        },

        kandidati: function(z) {
            const out = [];
            const sila = z.land_power;
            const bonus = z.bonus_obrana || 0;
            for (let sestek = 0; sestek * this.SESTKA_SILA <= sila; sestek++) {
                const zbytek = sila - sestek * this.SESTKA_SILA;
                if (zbytek % this.MAG_SILA) continue;
                const magu = zbytek / this.MAG_SILA;
                const obrana = Math.floor(
                    (sestek * this.SESTKA_OBRANA + magu * this.MAG_OBRANA) * (1 + bonus / 100));
                out.push({ sestek: sestek, magu: magu, obyvatel: z.min_utok - obrana - 1 });
            }
            return out;
        },

        slozeni: function(z, den) {
            if (!this.jeNeutralka(z)) return null;
            const vsichni = this.kandidati(z);

            if (z.spehnora != null) {
                const sedi = vsichni.filter(k => k.obyvatel === z.spehnora);

                if (sedi.length !== 1) return null;
                return { sestek: sedi[0].sestek, magu: sedi[0].magu,
                         obyvatel: sedi[0].obyvatel, zdroj: 'spehnora' };
            }

            if (den == null || isNaN(den)) return null;

            const strop = this.OBYV_ZAKLAD + den;
            for (let i = 0; i < vsichni.length; i++) {
                const k = vsichni[i];
                if (k.obyvatel > strop) continue;

                if (k.sestek > den * 2 + this.STROP_SESTEK) return null;
                if (k.magu > den * 2 + this.STROP_MAGU) return null;
                return { sestek: k.sestek, magu: k.magu, obyvatel: k.obyvatel, zdroj: 'den' };
            }
            return null;
        },

        duvod: function(z, den) {
            if (!this.jeNeutralka(z)) return 'neni-neutralka';
            if (this.slozeni(z, den)) return 'ok';
            if (z.spehnora != null) return 'spehnora-nesedi';
            if (den == null || isNaN(den)) return 'bez-dne';
            return 'odlogla';
        },

        moznosti: function(z, den) {
            if (!this.jeNeutralka(z)) return [];
            return this.kandidati(z)
                .filter(k => k.obyvatel >= 0)
                .map(k => {
                    const domku = Math.max(this.DOMU_MIN, k.sestek + k.magu + k.obyvatel);
                    return { sestek: k.sestek, magu: k.magu, obyvatel: k.obyvatel,
                             domku: domku, mo: Math.floor(3 * k.magu * k.magu / domku) };
                })
                .sort((a, b) => a.mo - b.mo);
        },

        mo: function(z, den) {
            const s = this.slozeni(z, den);
            if (!s) return null;
            const domku = Math.max(this.DOMU_MIN, s.sestek + s.magu + s.obyvatel);
            const vez = window.DarkElfUtils.parseTower(z.img_vez);
            const zaklad = s.magu > 0 ? (3 * s.magu * s.magu / domku) : 0;
            const mo = Math.floor(zaklad * (vez ? (vez.magMul || 1) : 1) + (vez ? (vez.magAdd || 0) : 0));
            return { mo: mo, magu: s.magu, sestek: s.sestek, obyvatel: s.obyvatel,
                     domku: domku, vez: vez, zdroj: s.zdroj };
        }
    };

    window.DarkElfUtils.Spells = {

        LIST: {

            'Magický štít':        { cena: 30,     typ: 'zlute' },
            'Mana na zlato':       { cena: 60,     typ: 'zlute' },
            'Spokojenost':         { cena: 80,     typ: 'zlute' },
            'Magický štít velký':  { cena: 90,     typ: 'zlute' },
            'Příznivé počasí':     { cena: 100,    typ: 'zlute' },
            'Pás zmatení':         { cena: 100,    typ: 'zlute' },
            'Magické klima':       { cena: 150,    typ: 'zlute' },
            'Požehnání':           { cena: 200,    typ: 'zlute' },
            'Vojenský štít':       { cena: 200,    typ: 'zlute' },
            'Vojenský štít velký': { cena: 400,    typ: 'zlute' },

            'Ukrást peníze':       { cena: 30,     typ: 'cervene' },
            'Ukrást manu':         { cena: 30,     typ: 'cervene' },
            'Nespokojenost':       { cena: 40,     typ: 'cervene' },
            'Krupobití':           { cena: 50,     typ: 'cervene' },
            'Magický vír':         { cena: 50,     typ: 'cervene' },
            'Kletba':              { cena: 100,    typ: 'cervene' },
            'Dvojitá kletba':      { cena: 190,    typ: 'cervene' },
            'Blesk':               { cena: 200,    typ: 'cervene' },
            'Bouře':               { cena: 250,    typ: 'cervene' },
            'Černá smrt':          { cena: 350,    typ: 'cervene' },
            'Smrtící démon':       { cena: 600,    typ: 'cervene' },
            'Zemětřesení':         { cena: 800,    typ: 'cervene' },
            'Uragán':              { cena: 1500,   typ: 'cervene' },
            'Démon kamene':        { cena: 4000,   typ: 'cervene' },
            'Démon magie':         { cena: 5000,   typ: 'cervene' },
            'Soudný den':          { cena: 100000, typ: 'cervene' },

            'Magický šíp':         { cena: 20,   typ: 'cervene', rasa: 'Lidé' },
            'Strach':              { cena: 50,   typ: 'cervene', rasa: 'Barbaři' },
            'Magické oko':         { cena: 50,   typ: 'zlute',   rasa: 'Hobiti' },
            'Nápoj lásky':         { cena: 60,   typ: 'zlute',   rasa: 'Enti' },
            'Děs obyvatelstva':    { cena: 100,  typ: 'cervene', rasa: 'Skuruti' },
            'Odražeč štítů':       { cena: 100,  typ: 'cervene', rasa: 'Temní elfové' },
            'Neovlivnitelnost':    { cena: 120,  typ: 'zlute',   rasa: 'Trpaslíci' },
            'Uzdravení':           { cena: 125,  typ: 'zlute',   rasa: 'Elfové' },
            'Povodeň':             { cena: 200,  typ: 'cervene', rasa: 'Skřeti' },
            'Zasypání':            { cena: 800,  typ: 'cervene', rasa: 'Mágové' },
            'Zmrtvýchvstání':      { cena: 1200, typ: 'zlute',   rasa: 'Nekromanti' }
        },

        ALIAS: {
            'spoko':   'Spokojenost',
            'nespo':   'Nespokojenost',
            'des':     'Děs obyvatelstva',
            'neovl':   'Neovlivnitelnost',
            'pozehn':  'Požehnání',
            'klima':   'Magické klima',
            'pocasi':  'Příznivé počasí',
            'oko':     'Magické oko',

            'smd':     'Smrtící démon',
            'cs':      'Černá smrt',
            'pz':      'Pás zmatení',
            'msv':     'Magický štít velký',
            'pozeh':   'Požehnání',

            'vsv':        'Vojenský štít velký',
            'vvs':        'Vojenský štít velký',
            'priznivko':  'Příznivé počasí',
            'krupky':     'Krupobití',
            'k':          'Kletba',
            'dk':         'Dvojitá kletba',
            'neovlivko':  'Neovlivnitelnost',
            'uzdravko':   'Uzdravení',
            'zmrtko':     'Zmrtvýchvstání',

            'vir':        'Magický vír',

            'napoj':      'Nápoj lásky',
            'pp':         'Příznivé počasí',
            'vms':        'Magický štít velký',

            'pas':        'Pás zmatení'
        },

        ZKRATKA: {
            'Spokojenost':         'spoko',
            'Nespokojenost':       'nespo',
            'Děs obyvatelstva':    'des',
            'Neovlivnitelnost':    'neovlivko',
            'Požehnání':           'Požeh',
            'Příznivé počasí':     'příznivko',
            'Magické oko':         'oko',
            'Krupobití':           'krupky',
            'Kletba':              'K',
            'Dvojitá kletba':      'DK',
            'Uzdravení':           'uzdrávko',
            'Zmrtvýchvstání':      'zmrtko',

            'Smrtící démon':       'SmD',
            'Černá smrt':          'ČS',
            'Magický štít velký':  'MŠV',
            'Nápoj lásky':         'nápoj',
            'Vojenský štít velký': 'VŠV',
            'Pás zmatení':         'PZ',
            'Magický vír':         'vír'
        },

        OSY: {
            'Spokojenost':      { porodnost:  1 },
            'Příznivé počasí':  { zlato:      1 },
            'Magické klima':    { mana:       1 },
            'Požehnání':        { porodnost:  1, zlato:  1, mana:  1 },
            'Nespokojenost':    { porodnost: -1 },
            'Krupobití':        { zlato:     -1 },
            'Magický vír':      { mana:      -1 },
            'Kletba':           { porodnost: -1, zlato: -1, mana: -1 },
            'Dvojitá kletba':   { porodnost: -2, zlato: -2, mana: -2 }
        },

        DRZI_OSU:  { 'Neovlivnitelnost': ['porodnost'] },
        LECI_OSU:  { 'Uzdravení': ['zlato', 'mana'] },

        kroky: function(nazev) {
            return this.OSY[nazev] || null;
        },

        KATEGORIE: [

            { nazev: 'Nejčastější',   kouzla: ['Spokojenost'] },
            { nazev: 'Nejčastější',   kouzla: ['Nespokojenost'] },
            { nazev: 'Hospodářské',   kouzla: ['Mana na zlato', 'Příznivé počasí', 'Magické klima',
                                               'Požehnání', 'Krupobití', 'Magický vír',
                                               'Kletba', 'Dvojitá kletba'] },
            { nazev: 'Obranné',       kouzla: ['Magický štít', 'Magický štít velký', 'Pás zmatení',
                                               'Vojenský štít', 'Vojenský štít velký'] },
            { nazev: 'Zlodějské',     kouzla: ['Ukrást peníze', 'Ukrást manu'] },
            { nazev: 'Destruktivní',  kouzla: ['Blesk', 'Bouře', 'Černá smrt', 'Smrtící démon',
                                               'Zemětřesení', 'Uragán', 'Démon kamene',
                                               'Démon magie', 'Soudný den'] }
        ],

        kategorie: function(nazev) {
            for (let i = 0; i < this.KATEGORIE.length; i++) {
                const j = this.KATEGORIE[i].kouzla.indexOf(nazev);
                if (j > -1) return { skupina: i, poradi: j, nazev: this.KATEGORIE[i].nazev };
            }

            const rasova = Object.keys(this.LIST).indexOf(nazev);
            return { skupina: this.KATEGORIE.length,
                     poradi: rasova > -1 ? rasova : 999,
                     nazev: 'Speciální' };
        },

        zkratka: function(nazev) {
            return this.ZKRATKA[nazev] || nazev;
        },

        norm: function(text) {
            return String(text == null ? '' : text)
                .toLowerCase()
                .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
                .replace(/_/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
        },

        _index: null,
        _build: function() {
            if (this._index) return this._index;
            const idx = {};
            for (const nazev in this.LIST) idx[this.norm(nazev)] = nazev;
            for (const zkratka in this.ALIAS) idx[this.norm(zkratka)] = this.ALIAS[zkratka];
            this._index = idx;
            return idx;
        },

        byName: function(text) {
            const t = this.norm(text);
            if (!t) return null;
            const idx = this._build();

            let klic = null;
            if (idx[t]) {
                klic = t;
            } else {
                for (const k in idx) {
                    if (t.indexOf(k) !== 0) continue;

                    const dalsi = t.charAt(k.length);
                    if (dalsi && /[^\W\d_]/u.test(dalsi)) continue;
                    if (!klic || k.length > klic.length) klic = k;
                }
            }
            if (!klic) return null;

            const nazev = idx[klic];
            const info = this.LIST[nazev];

            const raw = String(text == null ? '' : text);
            let zbytekRaw = '';
            for (let i = 1; i <= raw.length; i++) {
                if (this.norm(raw.slice(0, i)) === klic) { zbytekRaw = raw.slice(i).trim(); break; }
            }

            return {
                nazev: nazev,
                cena: info.cena,
                typ: info.typ,
                rasa: info.rasa || null,
                zbytek: t.slice(klic.length).trim(),
                zbytekRaw: zbytekRaw
            };
        },

        maSlevu: function(nazev) {
            const info = this.LIST[nazev];
            return !!info && info.typ === 'zlute';
        },

        slevaRozsah: function(mojeRasaId) {
            const out = { nejlepsi: 0, moje: 0, dostupne: false };
            try {
                const counts = window.DarkElfUtils.AllianceAPI.getRaceCounts();
                if (!counts || !counts.total) return out;
                out.dostupne = true;
                for (const id in counts.byId) {
                    const d = window.DarkElfUtils.AllianceAPI.getDiscount(parseInt(id, 10), 'spells');
                    if (d > out.nejlepsi) out.nejlepsi = d;
                }
                if (mojeRasaId != null) {
                    out.moje = window.DarkElfUtils.AllianceAPI.getDiscount(parseInt(mojeRasaId, 10), 'spells');
                }
            } catch (e) {  }
            return out;
        }
    };

    window.DarkElfUtils.SpellsCastAPI = {
        URL: '/spells_list.asp?sort=1',
        _CACHE: 'spells_cast',

        _idZOdkazu: function(a, klic) {
            const m = String((a && a.getAttribute('href')) || '').match(new RegExp(klic + '=(\\d+)'));
            return m ? parseInt(m[1], 10) : null;
        },

        parse: function(doc) {
            const out = { clenove: [], kouzla: [] };
            if (!doc || !doc.querySelectorAll) return out;
            const cist = (el) => String((el && el.textContent) || '').replace(/\s+/g, ' ').trim();

            doc.querySelectorAll('p').forEach(p => {
                const a = p.querySelector('a[href*="id_player="]');
                if (!a) return;
                const m = cist(p).match(/:\s*(\d+)\s*\/\s*(\d+),\s*s[íi]la:\s*(\d+)\s*-\s*(\d+)/i);
                if (!m) return;
                out.clenove.push({
                    jmeno: cist(a), id: this._idZOdkazu(a, 'id_player'),
                    seslano: parseInt(m[1], 10), celkem: parseInt(m[2], 10),
                    silaMin: parseInt(m[3], 10), silaMax: parseInt(m[4], 10)
                });
            });

            let kouzlic = null, kouzlicId = null, cil = null, cilId = null, samSobe = false;
            doc.querySelectorAll('th, p, span').forEach(el => {
                if (el.tagName === 'TH') {
                    if (!/Kouzla\s+vl[áa]dce/i.test(cist(el))) return;
                    const a = el.querySelector('a[href*="id_player="]');
                    kouzlic = a ? cist(a) : null;
                    kouzlicId = a ? this._idZOdkazu(a, 'id_player') : null;
                    cil = null; cilId = null; samSobe = false;
                    return;
                }
                if (el.tagName === 'P') {
                    const a = el.querySelector('a[href*="id_player_dest="]');
                    if (!a) return;
                    cil = cist(a);
                    cilId = this._idZOdkazu(a, 'id_player_dest');
                    samSobe = /s[áa]m\s+sob[ěe]/i.test(cist(el));
                    return;
                }

                const aZem = el.querySelector && el.querySelector(':scope > a[href*="spells_list.asp?l="]');
                if (!aZem) return;

                let zbytek = '';
                for (let n = aZem.nextSibling; n; n = n.nextSibling) zbytek += (n.textContent || '');
                const m = zbytek.replace(/\s+/g, ' ').match(/^\s*-\s*(.+?):\s*(-?\d+)/);
                if (!m) return;

                const info = window.DarkElfUtils.Spells.byName(m[1]);
                out.kouzla.push({
                    kouzlic: kouzlic, kouzlicId: kouzlicId,
                    cil: cil, cilId: cilId, samSobe: samSobe,
                    zeme: cist(aZem), zemeId: this._idZOdkazu(aZem, 'l'),
                    kouzlo: info ? info.nazev : m[1].trim(),
                    typ: info ? info.typ : null,
                    sila: parseInt(m[2], 10)
                });
            });
            return out;
        },

        fetch: async function(force) {
            const C = window.DarkElfUtils.Cache;
            if (!force) {
                const c = C.get('api', this._CACHE);
                if (c) return c;
            }
            const nahrada = () => {
                const c = C.get('api', this._CACHE);
                return c ? Object.assign({}, c, { stara: true }) : null;
            };
            try {
                const doc = await window.DarkElfUtils.fetchPage(this.URL);
                if (!doc) return nahrada();
                const data = this.parse(doc);

                if (!data.kouzla.length && !data.clenove.length) return nahrada();
                data.cas = Date.now();

                C.set('api', this._CACHE, data);
                return data;
            } catch (e) {
                console.warn('DarkElfUtils.SpellsCastAPI.fetch:', e.message);
                return nahrada();
            }
        },

        get: function() { return window.DarkElfUtils.Cache.get('api', this._CACHE); }
    };

    window.DarkElfUtils.AttacksAPI = {
        URL: '/attacks_list.asp?id_player=all',
        _CACHE: 'attacks',

        DOBYVACNY: 4,
        PRESUN: 1,

        _cislo: function(v) {
            const t = String(v == null ? '' : v).trim();
            return /^\d+$/.test(t) ? parseInt(t, 10) : null;
        },

        _bezDiakritiky: function(t) {
            return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        },

        _smer: function(td) {
            let t = '';
            for (let n = td.firstChild; n; n = n.nextSibling) {
                if (n.nodeName === 'BR') break;
                t += (n.textContent || '');
            }
            const cist = (x) => String(x).replace(/\s+/g, ' ').trim();
            const i = t.indexOf('=>');
            if (i < 0) return { odkud: '', kam: cist(t) };
            return { odkud: cist(t.slice(0, i)), kam: cist(t.slice(i + 2)) };
        },

        parse: function(doc) {
            const out = { utoky: [] };
            if (!doc || !doc.querySelectorAll) return out;
            doc.querySelectorAll('td[id_attack]').forEach(td => {
                const zemeId = this._cislo(td.getAttribute('id_to'));
                if (zemeId == null) return;
                const obranceId = this._cislo(td.getAttribute('id_defender'));
                const smer = this._smer(td);
                out.utoky.push({
                    id: this._cislo(td.getAttribute('id_attack')),
                    typ: this._cislo(td.getAttribute('id_type')),
                    typNazev: String(td.getAttribute('localized_name') || '').trim(),
                    utocnik: String(td.getAttribute('name_attacker') || '').trim(),
                    utocnikId: this._cislo(td.getAttribute('id_attacker')),
                    obrance: String(td.getAttribute('name_defender') || '').trim(),
                    obranceId: obranceId,
                    neutral: obranceId == null,
                    zemeId: zemeId,
                    zeme: smer.kam,
                    odkudId: this._cislo(td.getAttribute('id_from')),
                    odkud: smer.odkud,
                    sila: this._cislo(td.getAttribute('power')) || 0
                });
            });
            return out;
        },

        dobyvaneZeme: function(data) {
            const out = {};
            ((data && data.utoky) || []).forEach(u => {
                if (u.typ !== this.DOBYVACNY) return;
                (out[u.zemeId] = out[u.zemeId] || []).push(u);
            });
            return out;
        },

        _jeToOnaStranka: function(doc) {
            return this._bezDiakritiky((doc && doc.title) || '').indexOf('seznam vsech utok') > -1;
        },

        fetch: async function(force) {
            const C = window.DarkElfUtils.Cache;
            if (!force) {
                const c = C.get('api', this._CACHE);
                if (c) return c;
            }
            try {
                const doc = await window.DarkElfUtils.fetchPage(this.URL);
                if (!doc) return C.get('api', this._CACHE) || null;
                const data = this.parse(doc);

                if (!data.utoky.length && !this._jeToOnaStranka(doc)) {
                    return C.get('api', this._CACHE) || null;
                }
                C.set('api', this._CACHE, data);
                return data;
            } catch (e) {
                console.warn('DarkElfUtils.AttacksAPI.fetch:', e.message);
                return C.get('api', this._CACHE) || null;
            }
        },

        get: function() { return window.DarkElfUtils.Cache.get('api', this._CACHE); }
    };

    window.DarkElfUtils.BuildingsAPI = {
        URL: '/buildings_list.asp',
        TTL: 60,
        HAJ: 123,

        parse: function(doc) {
            const out = { zeme: [], stavby: {}, odkazu: 0, ikon: 0, ikonSeSrc: 0, slepa: true };
            if (!doc || !doc.querySelectorAll) return out;
            const zem = (cid) => {
                if (!out.stavby[cid]) { out.stavby[cid] = []; out.zeme.push(cid); }
                return out.stavby[cid];
            };
            const pridej = (cid, bid) => { const s = zem(cid); if (s.indexOf(bid) === -1) s.push(bid); };
            const postaveno = (img) => {
                const file = img ? ((img.getAttribute('src') || '').split('/').pop() || '') : '';
                return !!file && !file.startsWith('g');
            };

            const odkazy = doc.querySelectorAll('a[href*="b.asp"][href*="id_s="]');
            const ikony = doc.querySelectorAll('img[id^="St"]');
            out.odkazu = odkazy.length;
            out.ikon = ikony.length;
            ikony.forEach(i => { if ((i.getAttribute('src') || '').trim()) out.ikonSeSrc++; });

            if (odkazy.length) {
                odkazy.forEach(a => {
                    const href = a.getAttribute('href') || '';
                    const cm = href.match(/[?&]id=(\d+)/);
                    const bm = href.match(/[?&]id_s=(\d+)/);
                    if (!cm || !bm) return;
                    const cid = parseInt(cm[1], 10);
                    zem(cid);
                    if (postaveno(a.querySelector('img'))) pridej(cid, parseInt(bm[1], 10));
                });
            } else {
                ikony.forEach(img => {
                    const m = (img.id || '').match(/^St(\d+)_(\d+)_o$/);
                    if (!m) return;
                    const cid = parseInt(m[1], 10);
                    zem(cid);
                    if (postaveno(img)) pridej(cid, parseInt(m[2], 10));
                });
            }
            out.slepa = !out.zeme.length;
            return out;
        },

        fetch: async function() {
            try {
                const doc = await window.DarkElfUtils.fetchPage(this.URL, this.TTL);
                return doc ? this.parse(doc) : null;
            } catch (e) {
                console.warn('DarkElfUtils.BuildingsAPI.fetch:', e.message);
                return null;
            }
        },

        zapomen: function() {
            try { sessionStorage.removeItem('de_fetch:' + this.URL); } catch (e) {  }
        },

        ma: function(data, idZeme, idS) {
            if (!data || data.slepa) return null;
            const s = data.stavby[parseInt(idZeme, 10)];
            if (!s) return null;
            return s.indexOf(idS) !== -1;
        }
    };

    function _parseHeroIds(doc, countryId) {
        if (!doc) return [];
        const cid = String(countryId);
        const ids = [];
        const sber = (root) => {
            root.querySelectorAll('a[href*="hero.asp?h="]').forEach(link => {
                const m = (link.getAttribute('href') || '').match(/hero\.asp\?h=(\d+)/i);
                if (m) {
                    const id = parseInt(m[1], 10);
                    if (!ids.includes(id)) ids.push(id);
                }
            });
        };

        if (/^[\w-]+$/.test(cid)) {
            doc.querySelectorAll('[id="h' + cid + '"]').forEach(sber);
        } else {
            const el = doc.getElementById('h' + cid);
            if (el) sber(el);
        }
        return ids;
    }

    let _mapDocPromise = null, _mapDocDen = null;
    function _fetchMapDoc() {
        const den = _herniDen();
        if (!_mapDocPromise || (den != null && den !== _mapDocDen)) {
            _mapDocDen = den;
            _mapDocPromise = window.DarkElfUtils.fetchPage('/map_new.asp');
        }
        return _mapDocPromise;
    }

    function _herniDen() {
        const h = window.DarkElfUtils.MapAPI.getHeader();
        const den = h ? parseInt(h.den, 10) : NaN;
        return isNaN(den) ? null : den;
    }

    function _denMapy(doc) {
        const el = doc.getElementById('info_text');
        const m = el && (el.textContent || '').match(/den\s+(\d+)/i);
        return m ? parseInt(m[1], 10) : null;
    }

    function _ctiPolohu(countryId) {
        const z = window.DarkElfUtils.Cache.get('heroIds', countryId);
        if (z === null || Array.isArray(z)) return z;
        const den = _herniDen();
        if (z.den != null && den != null && z.den !== den) return null;
        return Array.isArray(z.ids) ? z.ids : null;
    }
    function _ulozPolohu(countryId, ids) {
        window.DarkElfUtils.Cache.set('heroIds', countryId, { den: _herniDen(), ids: ids });
    }

    if (window.location.pathname.toLowerCase().includes('map_new.asp') ||
        window.name === 'mapa') {

        window.parent.addEventListener('message', function(event) {
            const msg = event.data;
            if (!msg || msg.type !== 'DE_HERO_REQUEST' || !msg.id) return;
            const heroIds = _parseHeroIds(document, msg.id);
            try {
                window.parent.postMessage(
                    { type: 'DE_HERO_RESPONSE', id: msg.id, heroIds, den: _denMapy(document) },
                    '*'
                );
            } catch(e) {}
        });
    }

    window.DarkElfUtils.HeroStaty = {
        PLATNOST_MS: 10 * 60 * 1000,
        _STRANKY: /(?:^|\/)(?:hero|artefacts_list)\.asp$/i,

        get: function(id) {
            return window.DarkElfUtils.Cache.get('heroStat', id);
        },
        set: function(id, h) {
            return window.DarkElfUtils.Cache.set('heroStat', id, h, Date.now() + this.PLATNOST_MS);
        },
        zahod: function(id) {
            if (id == null || id === '') return;
            window.DarkElfUtils.Cache.set('heroStat', id, null);
        },

        idZAdresy: function(cesta, dotaz) {
            if (!this._STRANKY.test(String(cesta || ''))) return null;
            const m = String(dotaz || '').match(/[?&]h=(\d+)/i);
            return m ? m[1] : null;
        },

        _priNacteni: function(okno) {
            const id = this.idZAdresy(okno.location.pathname, okno.location.search);
            if (id == null) return;
            const self = this;
            this.zahod(id);
            okno.addEventListener('pagehide', function() { self.zahod(id); });
        }
    };

    async function nactiHrdinu(id) {

        const zCache = window.DarkElfUtils.HeroStaty.get(id);

        if (zCache && zCache.verze === 2) return zCache;

        const doc = await window.DarkElfUtils.fetchPage('/hero.asp?h=' + id);
        if (!doc) return null;

        const h = { id: id, verze: 2, jmeno: null, majitel: null, majitelId: null, stav: null,
                    zeme: null, zemeId: null,
                    utok: 0, obrana: 0, pctUtok: 0, pctObrana: 0, pctMagObrana: 0, sk: 0,
                    precteno: false };

        const portret = doc.querySelector('a[href*="artefacts_list.asp?h="]');
        const jmenoTd = portret && portret.closest('td') && portret.closest('td').nextElementSibling;
        if (jmenoTd) {
            h.jmeno = jmenoTd.textContent.replace(/ /g, ' ').trim().split(/\s{2,}|\n/)[0].trim();
        }

        for (const td of doc.querySelectorAll('td')) {
            const popisek = td.textContent.replace(/ /g, ' ').trim().toLowerCase();
            const hodnota = td.nextElementSibling;
            if (!hodnota) continue;
            const radek = td.closest('tr');
            const cisla = radek ? (radek.textContent.match(/-?\d+/g) || []) : [];

            if (popisek.indexOf('ve služb') === 0 || popisek.indexOf('ve sluzb') === 0) {
                h.majitel = hodnota.textContent.replace(/ /g, ' ').trim();
                const odkaz = hodnota.querySelector('a[href*="mapa.asp?hrac="]');
                const m = odkaz && odkaz.getAttribute('href').match(/hrac=(\d+)/);
                if (m) h.majitelId = m[1];
            } else if (popisek === 'stav') {
                h.stav = hodnota.textContent.trim();
            } else if (popisek === 'země' || popisek === 'zeme') {

                h.zeme = hodnota.textContent.replace(/\u00a0/g, ' ').trim() || null;
                const odkaz = hodnota.querySelector('a[href*="mapa.asp?zeme="]');
                const m = odkaz && odkaz.getAttribute('href').match(/zeme=(\d+)/);
                if (m) h.zemeId = m[1];
            } else if (popisek.indexOf('mag. obrana') === 0) {
                if (cisla.length) h.pctMagObrana = parseInt(cisla[0], 10) || 0;
            } else if (popisek.indexOf('síla kouzla') === 0 || popisek.indexOf('sila kouzla') === 0) {
                if (cisla.length) h.sk = parseInt(cisla[0], 10) || 0;
            } else if (popisek.indexOf('tok a obrana') >= 0) {
                h.precteno = true;
                if (cisla.length >= 2) { h.utok = parseInt(cisla[0], 10) || 0; h.obrana = parseInt(cisla[1], 10) || 0; }
                else if (cisla.length === 1) { h.utok = parseInt(cisla[0], 10) || 0; }
            } else if (popisek.indexOf('level útok') === 0 || popisek.indexOf('level tok') === 0) {
                if (cisla.length) h.pctUtok = parseInt(cisla[0], 10) || 0;
            } else if (popisek.indexOf('level obrana') === 0) {
                if (cisla.length) h.pctObrana = parseInt(cisla[0], 10) || 0;
            }
        }

        if (!h.precteno) return null;

        window.DarkElfUtils.HeroStaty.set(id, h);
        return h;
    }

    function jeMuj(h, mojeId, mojeJmeno) {
        if (h.majitel === null) return true;
        if (h.majitelId && mojeId && String(h.majitelId) === String(mojeId)) return true;
        return !!(mojeJmeno && h.majitel === mojeJmeno);
    }

    window.DarkElfUtils.HeroAPI = {

        getStat: nactiHrdinu,

        jeMuj: jeMuj,

        getIds: function(countryId, forceRefresh) {
            if (!forceRefresh) {
                const cached = _ctiPolohu(countryId);
                if (cached !== null) return Promise.resolve(cached);
            }

            function _fallback(duvod, resolve) {
                return _fetchMapDoc().then(doc => {
                    if (!doc) {
                        console.warn('DarkElfUtils.HeroAPI.getIds: ' + duvod + ' a záložní' +
                                     ' stažení map_new.asp selhalo (země ' + countryId + ')' +
                                     ' – počítá se BEZ hrdinů.');
                        resolve([]);
                        return;
                    }
                    const ids = _parseHeroIds(doc, countryId);
                    _ulozPolohu(countryId, ids);
                    console.warn('DarkElfUtils.HeroAPI.getIds: ' + duvod +
                                 ' – hrdiny (' + ids.length + ') jsem vzal ze staženého' +
                                 ' map_new.asp (země ' + countryId + ').');
                    resolve(ids);
                });
            }

            if (window.parent === window) {
                return new Promise((resolve) => _fallback('stránka běží mimo herní rámy', resolve));
            }

            return new Promise((resolve) => {
                const timeout = setTimeout(() => {
                    window.parent.removeEventListener('message', handler);

                    _fallback('mapový rám neodpověděl do 3 s', resolve);
                }, 3000);

                function handler(event) {
                    const msg = event.data;
                    if (!msg || msg.type !== 'DE_HERO_RESPONSE') return;
                    if (String(msg.id) !== String(countryId)) return;
                    clearTimeout(timeout);
                    window.parent.removeEventListener('message', handler);

                    const den = _herniDen();
                    if (msg.den != null && den != null && msg.den < den) {
                        _fallback('mapový rám je ještě ze dne ' + msg.den, resolve);
                        return;
                    }
                    const ids = msg.heroIds || [];
                    _ulozPolohu(countryId, ids);
                    resolve(ids);
                }

                window.parent.addEventListener('message', handler);
                try {
                    window.parent.postMessage(
                        { type: 'DE_HERO_REQUEST', id: countryId },
                        '*'
                    );
                } catch(e) {
                    clearTimeout(timeout);
                    window.parent.removeEventListener('message', handler);
                    _fallback('postMessage selhal (' + e.message + ')', resolve);
                }
            });
        }
    };

    let currentLeague = window.DarkElfUtils.getLeague();
    if (currentLeague !== 'DEFAULT' && !window.location.pathname.includes('login') && !window.location.pathname.includes('ligy.asp')) {
        localStorage.setItem("de_last_known_league", currentLeague);
    }

    window.DarkElfUtils.MapArrows = (function () {
        const NS = 'http://www.w3.org/2000/svg';
        const ID_VRSTVY = 'de-bm-sipky';
        const BARVY = { 4: '#ffb020', 3: '#ff5555', 1: '#5bc0ff' };
        const BARVA_JINA = '#f2f2f2';
        const BARVY_DNU = ['#ffb020', '#ff7a3d', '#e8577a'];
        const OK = '#62d26f', CHYBI = '#ff5555';
        const POZICE_ODZNAKU = [0.3, 0.7, 0.5];
        const USEKU_TRASY = 16;
        const zdroje = {};
        let vrstva = null, skupina = null, nakreslene = [];

        const prvek = (tag, a) => {
            const el = document.createElementNS(NS, tag);
            for (const k in a) if (a[k] !== null && a[k] !== undefined) el.setAttribute(k, a[k]);
            return el;
        };
        const mapa = () => document.getElementById('maps');

        function stredZeme(id) {
            const m = mapa(), land = document.getElementById('x' + id);
            if (!m || !land) return null;
            const a = m.getBoundingClientRect(), r = land.getBoundingClientRect(), z = +m.style.zoom || 1;
            return {
                x: (r.left - a.left + r.width / 2) / z - m.clientLeft + m.scrollLeft,
                y: (r.top - a.top + r.height / 2) / z - m.clientTop + m.scrollTop,
            };
        }

        function trasa(z, kam, pruh) {
            const dx = kam.x - z.x, dy = kam.y - z.y, delka = Math.hypot(dx, dy);
            if (delka < 1) return null;
            const zaklad = Math.min(38, delka * 0.16);
            const prohnuti = zaklad + pruh * Math.max(zaklad, 24);
            const cx = (z.x + kam.x) / 2 - dy / delka * prohnuti;
            const cy = (z.y + kam.y) / 2 + dx / delka * prohnuti;
            const bod = (t) => ({
                x: (1 - t) * (1 - t) * z.x + 2 * t * (1 - t) * cx + t * t * kam.x,
                y: (1 - t) * (1 - t) * z.y + 2 * t * (1 - t) * cy + t * t * kam.y,
            });
            const tz = POZICE_ODZNAKU[pruh % POZICE_ODZNAKU.length], o = bod(tz);
            return { d: `M ${z.x} ${z.y} Q ${cx} ${cy} ${kam.x} ${kam.y}`, x: o.x, y: o.y, tz, bod };
        }

        function vzdalenostOdTrasy(t, x, y) {
            let nejmene = Infinity, a = t.bod(0);
            for (let i = 1; i <= USEKU_TRASY; i++) {
                const b = t.bod(i / USEKU_TRASY);
                const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
                const k = d2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / d2)) : 0;
                nejmene = Math.min(nejmene, Math.hypot(x - a.x - k * dx, y - a.y - k * dy));
                a = b;
            }
            return nejmene;
        }

        function zajistiVrstvu(m) {
            if (!vrstva) {
                vrstva = prvek('svg', {});
                vrstva.id = ID_VRSTVY;

                vrstva.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;'
                    + 'pointer-events:none;z-index:15';
                const defs = prvek('defs', {});
                const hrot = (id, barva, sirka, vyska) => {
                    const h = prvek('marker', { id, viewBox: '0 0 9 8', refX: '7.5', refY: '4', orient: 'auto',
                        markerUnits: 'userSpaceOnUse', markerWidth: sirka, markerHeight: vyska });
                    h.appendChild(prvek('path', { d: 'M0 0 L9 4 L0 8 L3 4 Z', fill: barva }));
                    defs.appendChild(h);
                };
                Object.keys(BARVY).map((typ) => [typ, BARVY[typ]]).concat([['jiny', BARVA_JINA]]).forEach(([typ, barva]) => {
                    hrot(`de-bm-hrot-${typ}-moje`, barva, 17, 15);
                    hrot(`de-bm-hrot-${typ}-spojenec`, barva, 11, 10);
                });
                BARVY_DNU.forEach((barva, d) => hrot(`de-ma-hrot-den${d}`, barva, 17, 15));
                vrstva.appendChild(defs);
                skupina = prvek('g', {});
                vrstva.appendChild(skupina);
            }
            if (vrstva.parentNode !== m) m.appendChild(vrstva);
        }

        const jeMoje = (s) => !!(s.plan || s.muj);
        const klicUtoku = (s) => [s.z, s.do, s.typ, s.hrac === undefined ? '' : s.hrac, s.muj ? 1 : 0].join(':');

        function slij() {
            const skutecne = [], plany = [], videne = new Set();
            Object.keys(zdroje).forEach((jmeno) => zdroje[jmeno].forEach((s) => {
                if (!s || s.z === null || s.z === undefined || s.do === null || s.do === undefined) return;
                if (s.plan) { plany.push(Object.assign({}, s, { druh: 'plan' })); return; }
                const k = klicUtoku(s);
                if (videne.has(k)) return;
                videne.add(k);
                skutecne.push(Object.assign({}, s, { druh: 'bezPlanu' }));
            }));
            const zbyle = [];
            plany.forEach((p) => {
                const u = skutecne.find((s) => s.muj && s.druh === 'bezPlanu'
                    && String(s.z) === String(p.z) && String(s.do) === String(p.do) && s.typ === p.typ);
                if (u) { u.druh = 'sPlanem'; u.planem = p; } else zbyle.push(p);
            });

            skutecne.sort((a, b) => Number(!!a.muj) - Number(!!b.muj) || (b.typ || 0) - (a.typ || 0));
            return skutecne.concat(zbyle);
        }

        function pruhy(seznam) {
            const obsazeno = new Map(), out = new Map();
            seznam.filter(jeMoje).concat(seznam.filter((s) => !jeMoje(s))).forEach((s) => {
                const k = s.z + '>' + s.do, p = obsazeno.get(k) || 0;
                obsazeno.set(k, p + 1);
                out.set(s, p);
            });
            return out;
        }

        function cara(s, t) {
            if (s.druh === 'plan') {
                const den = Math.max(0, Math.min(2, s.den || 0));
                const prisun = s.typ === 1;
                const barva = prisun ? BARVY[1] : BARVY_DNU[den];
                const g = prvek('g', { class: 'de-ma-plan', 'data-z': s.z, 'data-do': s.do, 'data-stitek': s.stitek });
                g.style.filter = 'drop-shadow(0 0 1px #000)';
                g.appendChild(prvek('path', {
                    class: 'de-ma-cara', 'data-typ': s.typ, d: t.d, fill: 'none', stroke: barva, 'stroke-linecap': 'round',
                    'stroke-width': prisun ? 2.2 : 3, 'stroke-dasharray': '9 6',
                    'marker-end': prisun ? 'url(#de-bm-hrot-1-moje)' : `url(#de-ma-hrot-den${den})`,
                }));
                return g;
            }
            const barva = BARVY[s.typ] || BARVA_JINA;
            const typ = BARVY[s.typ] ? s.typ : 'jiny';
            const g = prvek('g', {
                class: 'de-bm-sipka ' + (s.muj ? 'de-bm-sipka-moje' : 'de-bm-sipka-spojenec'),
                'data-z': s.z, 'data-do': s.do,
            });
            g.style.filter = 'drop-shadow(0 0 1px #000)';
            const p = prvek('path', {
                class: 'de-bm-cara', 'data-typ': s.typ, d: t.d, fill: 'none', stroke: barva, 'stroke-linecap': 'round',
                'stroke-width': s.muj ? 3.4 : 1.6,
                'marker-end': `url(#de-bm-hrot-${typ}-${s.muj ? 'moje' : 'spojenec'})`,
            });
            if (!s.muj) p.setAttribute('stroke-dasharray', '6 4');
            g.appendChild(p);
            return g;
        }

        function obsahOdznaku(s) {
            if (s.druh === 'plan') {
                if (s.sila === null || s.sila === undefined) return null;
                const okraj = s.typ === 1 ? BARVY[1] : (s.stav === 'chybi' ? CHYBI : OK);
                return { text: String(s.sila), okraj, moje: true, carky: '3 2', tlustsi: false, trida: 'de-ma-odznak' };
            }
            if (!s.odznak || s.sila === null || s.sila === undefined) return null;
            let text = String(s.sila), okraj = BARVY[s.typ] || BARVA_JINA, tlustsi = false;
            if (s.druh === 'sPlanem' && s.planem.potreba !== null && s.planem.potreba !== undefined) {
                const stacilo = s.sila >= s.planem.potreba;
                text += stacilo ? ' ✓' : ' ✗';
                okraj = stacilo ? OK : CHYBI;
                tlustsi = true;
            }
            return {
                text, okraj, moje: !!s.muj, carky: s.muj ? null : '3 2', tlustsi,
                trida: 'de-bm-odznak ' + (s.muj ? 'de-bm-odznak-moje' : 'de-bm-odznak-spojenec') + (s.druh === 'sPlanem' ? ' de-ma-splanem' : ''),
            };
        }

        function odznak(s, o, bod) {
            const g = prvek('g', { class: o.trida, 'data-z': s.z, 'data-do': s.do, 'data-typ': s.typ,
                'data-hrac': s.plan ? null : (s.hrac === null || s.hrac === undefined ? '' : s.hrac) });
            g.style.filter = 'drop-shadow(0 0 1px #000)';
            const [pismo, , , vyska] = o.moje ? [12.5, 8.5, 13, 18] : [10.5, 7, 9, 14];
            const ramecek = prvek('rect', {
                x: bod.x - o.sirka / 2, y: bod.y - vyska / 2, width: o.sirka, height: vyska, rx: o.moje ? 6 : 4,
                fill: '#170a05', stroke: o.okraj, 'stroke-width': o.tlustsi ? 2.4 : (o.moje ? 1.5 : 1.2),
            });
            if (o.carky) ramecek.setAttribute('stroke-dasharray', o.carky);
            g.appendChild(ramecek);
            const popis = prvek('text', {
                x: bod.x, y: bod.y + 0.5, fill: '#fff', 'font-family': 'Arial', 'font-size': pismo, 'font-weight': 'bold',
                'text-anchor': 'middle', 'dominant-baseline': 'central',
            });
            popis.textContent = o.text;
            g.appendChild(popis);
            return g;
        }

        function kresli() {
            const m = mapa();
            if (!m) return;
            const seznam = slij(), pruh = pruhy(seznam);
            const sipky = [], odznakySpojencu = [], odznaky = [], obsazeno = [];
            nakreslene = [];
            seznam.forEach((s) => {
                const a = stredZeme(s.z), b = stredZeme(s.do);
                const t = a && b ? trasa(a, b, pruh.get(s)) : null;
                if (!t) return;
                nakreslene.push({ s, t });
                sipky.push(cara(s, t));
            });

            const prekryva = (r) => obsazeno.some((q) => r.x < q.x + q.w + 2 && q.x < r.x + r.w + 2 && r.y < q.y + q.h + 2 && q.y < r.y + r.h + 2);
            const umisti = (o, t) => {
                let nej = null;
                for (const krok of [0, 0.08, -0.08, 0.16, -0.16, 0.24, -0.24, 0.32, -0.32]) {
                    const p = t.bod(Math.max(0.12, Math.min(0.88, t.tz + krok)));
                    const r = { x: p.x - o.sirka / 2, y: p.y - o.vyska / 2, w: o.sirka, h: o.vyska };
                    if (!nej) nej = { p, r };
                    if (!prekryva(r)) { nej = { p, r }; break; }
                }
                obsazeno.push(nej.r);
                return nej.p;
            };
            const sOdznakem = nakreslene.map((n) => ({ n, o: obsahOdznaku(n.s) })).filter((x) => x.o);
            sOdznakem.forEach(({ o }) => {
                const [, znak, okraj, vyska] = o.moje ? [12.5, 8.5, 13, 18] : [10.5, 7, 9, 14];
                o.sirka = o.text.length * znak + okraj;
                o.vyska = vyska;
            });
            sOdznakem.filter((x) => x.o.moje).concat(sOdznakem.filter((x) => !x.o.moje)).forEach(({ n, o }) => {
                (o.moje ? odznaky : odznakySpojencu).push(odznak(n.s, o, umisti(o, n.t)));
            });
            if (!sipky.length) {
                if (vrstva) vrstva.remove();
                return;
            }
            zajistiVrstvu(m);

            skupina.replaceChildren(...sipky, ...odznakySpojencu, ...odznaky);
        }

        return {

            set: function (jmeno, sipky) {
                zdroje[jmeno] = Array.isArray(sipky) ? sipky : [];
                kresli();
            },

            prekresli: kresli,

            vrstva: function () { return vrstva; },

            naBode: function (x, y, dosah, filtr) {
                let nej = null, d = dosah;
                nakreslene.forEach((n) => {
                    if (filtr && !filtr(n.s)) return;
                    const v = vzdalenostOdTrasy(n.t, x, y);
                    if (v <= d) { d = v; nej = n.s; }
                });
                return nej;
            },
            stredZeme: stredZeme,
            BARVY: BARVY,
            BARVY_DNU: BARVY_DNU,
        };
    })();

    document.addEventListener('click', function(e) {
        if (localStorage.getItem('de_picker_mode') === 'hero') {
            const link = e.target.closest('a');
            if (link && link.href && link.href.toLowerCase().includes('hero.asp?h=')) {
                e.preventDefault();
                e.stopPropagation();
                let m = link.href.match(/hero\.asp\?h=(\d+)/i);
                if (m) {
                    localStorage.removeItem('de_picker_mode');
                    let overlay = document.getElementById('de-picker-overlay');
                    if (overlay) overlay.remove();

                    const msg = { type: 'DE_HERO_PICKED', id: m[1] };
                    const broadcast = (win) => {
                        try { win.postMessage(msg, '*'); } catch(err){}
                        try {
                            for(let i=0; i<win.frames.length; i++) {
                                broadcast(win.frames[i]);
                            }
                        } catch(err){}
                    };
                    broadcast(window.top);
                }
            }
        }
    }, true);

    try { window.DarkElfUtils.HeroStaty._priNacteni(window); }
    catch (e) { console.warn('DarkElfUtils.HeroStaty:', e); }

    try { window.DarkElfUtils.Prihlaseni._priNacteni(); }
    catch (e) { console.warn('DarkElfUtils.Prihlaseni:', e); }

    console.log(`[DarkElfUtils v${window.DarkElfUtils.VERSION}] Inicializováno pro ligu: ${currentLeague}`);

})();

}

(async function () {
    'use strict';

    if (window.__deRozjezdBezi) return;
    window.__deRozjezdBezi = true;

    const jeMapa = /\/(mapa|map_new)\.asp/i.test(location.pathname);

    if (window.top === window && /\/world\.htm/i.test(location.pathname)) {
        try { sessionStorage.removeItem('de_rozjezd_otevreny'); } catch (e) { }
        return;
    }
    if (!jeMapa && document.body.id !== 'centrala') return;
    if (!window.DarkElfUtils) {
        console.error("Dark Elf - Rozjezd: Nenalezeno jádro 'Dark Elf - Core Utils'!");
        return;
    }

    if (!window.DarkElfUtils.UnitPrices) {
        console.error('Dark Elf - Rozjezd: jádro v' + window.DarkElfUtils.VERSION
            + ' nemá ceník jednotek (potřeba ≥ 2.45). Aktualizuj Core Utils nebo Magického správce.');
        return;
    }

    function rjHostitel() {
        return rjVSousednimRamu('__deRozjezd');
    }

    function rjVSousednimRamu(klic) {
        try {
            const ramy = window.parent && window.parent !== window ? window.parent.frames : [];
            for (let i = 0; i < ramy.length; i++) {
                try { if (ramy[i] !== window && ramy[i][klic]) return ramy[i][klic]; } catch (e) { }
            }
        } catch (e) { }
        return null;
    }

    const jeVojsko = !jeMapa && /\/utok\.asp/i.test(location.pathname) && !!document.querySelector('input[name="T1"]');

    let targetTd = null, parentTr = null;
    if (!jeMapa) {

        const host = rjHostitel();
        if (host) { try { host.obnov(); } catch (e) { } }
        const searchText = 'Pro získání země potřebuješ poslat dobyvačný útok o síle:';
        targetTd = Array.from(document.querySelectorAll('td')).find(td => td.textContent.includes(searchText));
        if (!targetTd && !jeVojsko) return;
        parentTr = targetTd ? targetTd.closest('tr') : null;
        if (targetTd && !parentTr) return;
    }

    if (!window.DarkElfUtils.Utok || !window.DarkElfUtils.HeroAPI.getStat) {
        console.error('Dark Elf - Rozjezd: jádro je starší než v2.38 (chybí Utok / HeroAPI.getStat).');
        if (jeMapa || jeVojsko) return;
        const tr = document.createElement('tr');
        tr.id = 'rj-radek';
        tr.innerHTML = `<td colspan="${targetTd.colSpan || 2}" style="text-align:center; padding:4px 0; color:#ff6666; font-size:11px;">`
            + 'Rozjezd potřebuje Core Utils v2.38 — přeinstaluj jádro</td>';
        parentTr.parentElement.appendChild(tr);
        return;
    }

    function cilZeStranky(doc) {
        const odkaz = doc.querySelector('th[colspan] a[href*="mapa.asp?zeme="]');
        const m = odkaz && odkaz.getAttribute('href').match(/zeme=(\d+)/);
        return m ? m[1] : null;
    }
    function rjZemeTady() {
        for (const w of (jeMapa ? rjRamy() : [window])) {
            try {
                const d = w.document;
                if (!d || !d.body || d.body.id !== 'centrala') continue;
                const p = new URLSearchParams(w.location.search);
                return cilZeStranky(d) || p.get('id') || p.get('zem') || p.get('z') || 'default';
            } catch (e) { }
        }
        return 'default';
    }

    const UnitStats = window.DarkElfUtils.UnitStats;
    try { await window.DarkElfUtils.MapAPI.fetch(); } catch (e) {  }
    const mojeRasa = window.DarkElfUtils.MapAPI.getMyRace();
    const raceName = (mojeRasa && UnitStats[mojeRasa.key]) ? mojeRasa.key : 'men';
    const czechRaceName = window.DarkElfUtils.Races.byKey(raceName)?.cz || raceName;
    function cislo(v) {
        return Math.max(0, parseInt(v, 10) || 0);
    }

    let rjVlastni = false;
    const rjRasa = () => (rjVlastni && rjPlan && UnitStats[rjPlan.rasa]) ? rjPlan.rasa : raceName;
    const rjRasaCz = () => window.DarkElfUtils.Races.byKey(rjRasa())?.cz || rjRasa();
    const rjUtoky = () => { const r = UnitStats[rjRasa()]; return [r[1].attack, r[2].attack, r[3].attack]; };

    function spocitejUtok(t1, t2, t3, o) {
        return window.DarkElfUtils.Utok.sila([t1, t2, t3], Object.assign({}, o, { utoky: rjUtoky() }));
    }
    const nactiHrdinu = (id) => window.DarkElfUtils.HeroAPI.getStat(id);
    const jeMuj = (h, mojeId, mojeJmeno) => window.DarkElfUtils.HeroAPI.jeMuj(h, mojeId, mojeJmeno);

    let posadkyZemi = {}, posadkySnimek = null;

    function posadkaZeme(zemId) {
        if (!zemId) return null;

        const snimek = window.DarkElfUtils.Cache.get('api', 'map_json');
        if (snimek !== posadkySnimek) { posadkyZemi = {}; posadkySnimek = snimek; }
        if (!(zemId in posadkyZemi)) {
            const p = window.DarkElfUtils.MapAPI.getPrivate(zemId);

            if (p) posadkyZemi[zemId] = [cislo(p.doma_war1), cislo(p.doma_war2), cislo(p.doma_war3)];
            if (!p) {
                console.warn('Kalkulačka dobytí: k zemi ' + zemId + ' nemám private data,'
                    + ' posádku neznám (počítám s nulou).');
            }
        }
        return posadkyZemi[zemId];
    }

    const RJ_DNY = ['DNES', 'ZÍTRA', 'POZÍTŘÍ'];

    const rjMaxVetvi = (dny) => ({ 1: 16, 2: 8, 3: 4 })[Math.min(3, Math.max(1, parseInt(dny, 10) || 1))];

    const RJ_MAX_ZDROJU = 16;
    const RJ_PREDVOLBY = [

        { nazev: '1 › 4 › 6 › 8', dny: 3, zdroju: 1, vetve: [{ zdroj: 0, dal: ['utok', 'utok'] },
            { zdroj: 0, dal: ['utok', 'utok'] }, { zdroj: 0, dal: ['presun'] }] },

        { nazev: '2 › 6 › 10', dny: 2, zdroju: 2, vetve: [{ zdroj: 0, dal: ['utok'] }, { zdroj: 0, dal: ['utok'] },
            { zdroj: 1, dal: ['utok'] }, { zdroj: 1, dal: ['utok'] }] },

        { nazev: '2 › 5 › 7', dny: 2, zdroju: 2, vetve: [{ zdroj: 0, dal: ['utok'] }, { zdroj: 0, dal: ['utok'] },
            { zdroj: 1, dal: ['presun'] }] }
    ];
    const RJ_STRUKTURY = 'de_rozjezd_struktury';

    function rjSt(P) {
        P = P || rjPlan;
        const dny = Math.min(3, Math.max(1, parseInt(P.dny, 10) || 1));
        const den = [[], [], []], pred = {}, dalsi = {}, vetev = {}, denKroku = {};
        (P.vetve || []).forEach((v, i) => v.kroky.forEach((x, d) => {
            if (d >= dny) return;
            den[d].push(x); vetev[x] = i; denKroku[x] = d;
            if (d > 0) pred[x] = v.kroky[d - 1];
            if (d + 1 < dny) dalsi[x] = v.kroky[d + 1];
        }));
        return { dny: dny, den: den, pred: pred, dalsi: dalsi, vetev: vetev, denKroku: denKroku,
                 zdroj: (x) => ((P.vetve[vetev[x]] || {}).zdroj) || 0 };
    }

    function rjHrdinaKroky(P, st) {
        P = P || rjPlan; st = st || rjSt(P);
        const S = P.sloty;
        const x0 = st.den[0].filter(x => S[x] && S[x].zem && S[x].h)[0];
        if (!x0) return [];
        const out = [x0];
        for (let x = x0, y = st.dalsi[x0]; y && rjUtociDal(S[x]) && S[y] && S[y].zem && !S[y].hz; y = st.dalsi[y]) {
            out.push(y);
            x = y;
        }
        return out;
    }

    function rjHrdinaJinde(P, st, x) {
        const hrd = (rjHrdinove || []).filter(h => String(h.id) === String(P.hrdina))[0];
        const zdrojX = (P.zdroje[st.zdroj(x)] || {}).zem;
        return !!(hrd && zdrojX && String(hrd.zem) !== String(zdrojX) && !P.sloty[x].h);
    }

    function rjKandidatiHrdiny(P, st) {
        const S = P.sloty;
        const dnes = st.den[0].filter(x => S[x] && S[x].zem);
        if (dnes.some(x => S[x].h)) return [];
        if (!(cislo(P.heroAbs) > 0 || cislo(P.heroPct) > 0)) return [];
        const H = rjHotove(P);
        return dnes.filter(x => !(H[x] && H[x].u) && !rjHrdinaJinde(P, st, x));
    }

    function rjJinam(P, st, x) {
        const vl = st.zdroj(x);
        return (P.zdroje || []).map((z, i) => i).filter(i => i !== vl && P.zdroje[i].jinam);
    }

    function rjCileStruktury(P, st) {
        const S = P.sloty, cile = {};
        for (let d = 1; d < st.dny; d++) {
            cile[d] = st.den[d].filter(y => {
                if (!S[y] || !S[y].zem) return false;
                for (let x = st.pred[y]; x; x = st.pred[x]) if (!S[x].zem || !rjUtociDal(S[x])) return false;
                return true;
            });
        }
        return cile;
    }

    function rjCileVPlanu(P, st) {
        st = st || rjSt(P);
        const S = P.sloty || {}, out = new Map(), platne = rjCileStruktury(P, st);
        for (let d = 0; d < st.dny; d++) {
            (d === 0 ? st.den[0] : (platne[d] || [])).forEach(x => {
                const z = S[x] && S[x].zem;
                if (!z || z === RJ_VLASTNI_ZEM) return;
                if (!out.has(String(z))) out.set(String(z), []);
                out.get(String(z)).push(x);
            });
        }
        return out;
    }

    const rjStitek = (i) => i < 26 ? String.fromCharCode(65 + i)
        : String.fromCharCode(64 + Math.floor(i / 26)) + String.fromCharCode(65 + i % 26);

    function rjVolnyStitek(P) {
        const pouzite = {};
        (P.vetve || []).forEach(v => v.kroky.forEach(x => { pouzite[x] = true; }));
        for (let i = 0; i < 26 * 27; i++) { const x = rjStitek(i); if (!pouzite[x]) return x; }
        return null;
    }

    function rjNovySlot() {

        return { zem: '', pu: '', u: [0, 0, 0], p: [0, 0, 0], pj: [], h: false, hz: false, r: false, w: false,
                 stret: false, maxv: false, dal: 'utok', obr: '', t3: '' };
    }

    function rjNovyZdroj(P, uz) {
        const pouzite = (uz || P.zdroje || []).map(z => String(z.zem));
        const volna = (rjData ? rjData.moje : []).find(z => pouzite.indexOf(z.id) === -1);
        return { zem: (!rjVlastni && volna) ? volna.id : '', dom: ['', '', ''], limit: '', jinam: false,
                 verbZ: rjVerbZNovy(P), st: {}, po: {} };
    }

    function rjNazevStruktury(P) {
        P = P || rjPlan;
        const st = rjSt(P), S = P.sloty;
        const pocty = [P.zdroje.length];
        for (let d = 0; d < st.dny; d++) {
            const utoku = st.den[d].filter(x => {
                if (!(S[x] || {}).zem && (P.zdroje[st.zdroj(x)] || {}).jinam) return false;
                for (let y = st.pred[x]; y; y = st.pred[y]) if (!rjUtociDal(S[y])) return false;
                return true;
            }).length;
            pocty.push(pocty[pocty.length - 1] + utoku);
        }
        return pocty.join(' › ');
    }

    function rjTvarPlanu(P) {
        const st = rjSt(P);
        return { nazev: rjNazevStruktury(P), dny: st.dny, zdroju: P.zdroje.length,
                 vetve: P.vetve.map(v => ({ zdroj: v.zdroj,
                     dal: v.kroky.slice(0, 2).map(x => rjDal(P.sloty[x])) })) };
    }

    function rjPouzijStrukturu(P, tvar) {
        const zdroje = [];
        for (let i = 0; i < tvar.zdroju; i++) zdroje.push(P.zdroje && P.zdroje[i] ? P.zdroje[i] : rjNovyZdroj(P, zdroje));
        P.zdroje = zdroje;
        P.dny = tvar.dny;
        P.sloty = {};
        P.rozdel = {};
        P.vetve = tvar.vetve.map(v => ({ zdroj: Math.min(v.zdroj, zdroje.length - 1), kroky: [] }));
        P.den0 = rjHerniDen();

        for (let d = 0; d < 3; d++) {
            P.vetve.forEach((v, i) => {
                const x = rjVolnyStitek(P);
                v.kroky.push(x);
                P.sloty[x] = rjNovySlot();
                const dal = (tvar.vetve[i].dal || [])[d];
                if (dal === 'presun' || dal === 'nic') P.sloty[x].dal = dal;
            });
        }
        P.navrhInfo = '';
    }

    function rjUlozeneStruktury() {
        try { const a = JSON.parse(localStorage.getItem(RJ_STRUKTURY)); return Array.isArray(a) ? a : []; }
        catch (e) { return []; }
    }

    function rjUlozStrukturu(P) {
        const t = rjTvarPlanu(P);
        const a = rjUlozeneStruktury().filter(s => s.nazev !== t.nazev);
        a.push(t);
        try { localStorage.setItem(RJ_STRUKTURY, JSON.stringify(a)); return true; } catch (e) { return false; }
    }

    function rjSmazStrukturu(nazev) {
        try { localStorage.setItem(RJ_STRUKTURY, JSON.stringify(rjUlozeneStruktury().filter(s => s.nazev !== nazev))); }
        catch (e) { }
    }

    const RJ_CENY = window.DarkElfUtils.UnitPrices;

    function rjPotrebnyUtok(z, den, dny, narust, obyvDen) {
        if (!z || z.min_utok == null) return null;
        const N = window.DarkElfUtils.NeutralAPI;
        const k = 1 + (z.bonus_obrana || 0) / 100;
        const s = (N && N.slozeni && !z.vlastni) ? N.slozeni(z, den) : null;
        let obrana, obyv;
        if (s) {
            obrana = s.sestek * N.SESTKA_OBRANA + s.magu * N.MAG_OBRANA;
            obyv = s.obyvatel;
        } else {
            obyv = 10 + (parseInt(den, 10) || 0);
            obrana = Math.max(0, (z.min_utok - obyv - 1) / k);
        }
        if (!dny) return { pu: z.min_utok, presne: !!s };
        return { pu: Math.floor((obrana + dny * narust) * k) + obyv + dny * obyvDen + 1, presne: !!s };
    }

    function rjZtraty(pocty, sila, pu) {
        if (!(sila > 0)) return pocty.slice();
        if (pu >= 3 * sila) return pocty.slice();
        const r = pu / sila;
        return pocty.map(n => Math.floor(n * r / 3));
    }

    function rjKolikJesteTreba(druh, pocty, pu, sila) {
        const s = (n) => { const c = pocty.slice(); c[druh] += n; return sila(c); };
        if (s(0) >= pu) return 0;
        let horni = 1;
        while (s(horni) < pu) { horni *= 2; if (horni > 1000000) return null; }
        let dolni = Math.floor(horni / 2) + 1;
        while (dolni < horni) {
            const m = Math.floor((dolni + horni) / 2);
            if (s(m) >= pu) horni = m; else dolni = m + 1;
        }
        return dolni;
    }

    function rjObrancu(z, den, dny, nejmene) {
        if (!z || z.min_utok == null) return 0;
        const jednotek = nejmene ? 1 : 4, obyvatel = nejmene ? 0 : 1;
        const N = window.DarkElfUtils.NeutralAPI;
        const s = (N && N.slozeni && !z.vlastni) ? N.slozeni(z, den) : null;
        if (s) return s.sestek + s.magu + jednotek * dny + s.obyvatel + obyvatel * dny;
        const obyv = 10 + (parseInt(den, 10) || 0);
        const k = 1 + (z.bonus_obrana || 0) / 100;
        return Math.max(0, Math.round((z.min_utok - obyv - 1) / k / 4.5)) + jednotek * dny + obyv + obyvatel * dny;
    }

    function rjRozdelUmerne(celkem, vahy) {
        const sum = vahy.reduce((a, b) => a + b, 0);
        if (!(sum > 0) || !(celkem > 0)) return vahy.map(() => 0);
        const out = vahy.map(w => Math.floor(celkem * w / sum));
        let zbytek = celkem - out.reduce((a, b) => a + b, 0);
        const poradi = vahy.map((w, i) => i).sort((a, b) => vahy[b] - vahy[a]);
        for (let k = 0; zbytek > 0; k = (k + 1) % poradi.length, zbytek--) out[poradi[k]]++;
        return out;
    }

    function rjLimitZdroje(z, rezerva) {
        if (z.limitVerbu != null) return z.limitVerbu;
        if (!z.priv || z.priv.obyvatel == null || z.priv.domu == null) return null;
        return Math.max(0, Math.floor(z.priv.obyvatel - rezerva * (z.priv.domu + (z.priv.dokupRust || 0))));
    }

    const rjSmiVerb = (z, t) => (((z || {}).verbZ) || [])[t] !== false;

    const rjVerbZNovy = (P) => (((P || {}).zdroje || [])[0] || {}).verbZ
        ? [0, 1, 2].map(t => rjSmiVerb(P.zdroje[0], t)) : RJ_VERB_VYCHOZI.slice();

    const RJ_VERB_VYCHOZI = [true, false, false];

    const rjVerbZUlozeny = (z, ul) => Array.isArray((z || {}).verbZ) ? [0, 1, 2].map(t => z.verbZ[t] !== false)
        : (Array.isArray((ul || {}).verbZ) ? [0, 1, 2].map(t => !!ul.verbZ[t]) : RJ_VERB_VYCHOZI.slice());

    const rjSmiVerbZdroju = (zdroje) => (zdroje || []).map(z => [0, 1, 2].map(t => rjSmiVerb(z, t)));

    const RJ_CECH = [null, { cz: 'Cech války', zl: 3000 }, { cz: 'Cech magie', zl: 3500 }];

    const RJ_STAVBY = [
        { k: 'm', cz: 'Polní modlitebna', zl: 700, mana: 100, co: '+30 útok, když je útok aspoň 100' },
        { k: 'c', cz: 'Kamenné cesty', zl: 1600, mana: 0, co: 'útok +5 %' },
        { k: 'k', cz: 'Katapult', zl: 2000, mana: 0, co: '+60 útok, když je útok aspoň 200' },
        { k: 'a', cz: 'Aréna', zl: 3600, mana: 0, co: 'útok +10 %' }
    ];

    const rjCenaStaveb = (z, poleCeny) => RJ_STAVBY.reduce((a, b) => a + (((z || {}).st || {})[b.k] ? b[poleCeny] : 0), 0);

    const rjCenaCechu = (verb) => [1, 2].reduce((a, t) => a + (verb[t] > 0 ? RJ_CECH[t].zl : 0), 0);

    const RJ_POROD = [
        { k: 's', cz: 'Sýpka', zl: 1000, mana: 0, co: 'přírůstek obyvatel +2 za kolo' },
        { k: 'h', cz: 'Magický háj', zl: 300, mana: 5, co: 'přírůstek obyvatel +1 za kolo' }
    ];
    const rjJeEnt = () => rjRasaCz() === 'Enti';

    const rjCenaPorodu = (priv, poleCeny) => !priv ? 0
        : (priv.sypkaZk ? RJ_POROD[0][poleCeny] : 0) + (priv.hajZk ? RJ_POROD[1][poleCeny] : 0);

    function rjRozdelVerb(v, limity, smi, naDoraz) {
        const out = limity.map(() => [0, 0, 0]), volno = limity.map(l => l || 0);
        const sirka = limity.map((l, i) => smi ? [0, 1, 2].filter(t => smi[i][t]).length : 3);

        const dor = (i) => (naDoraz && naDoraz[i]) ? 0 : 1;
        [2, 1, 0].forEach(t => {
            let n = v[t];
            const poradi = limity.map((l, i) => i).filter(i => !smi || smi[i][t])
                .sort((a, b) => (dor(a) - dor(b)) || (sirka[a] - sirka[b]));
            for (let k = 0; k < poradi.length && n > 0; k++) {
                const i = poradi[k], kolik = Math.min(n, volno[i]);
                out[i][t] += kolik; volno[i] -= kolik; n -= kolik;
            }
        });
        return out;
    }

    function rjKolikVerbovat(d, vz) {
        const limity = d.zdroje.map(z => rjLimitZdroje(z, d.rezerva));
        const smi = rjSmiVerbZdroju(d.zdroje);
        const naDoraz = d.naDoraz || [];
        const prazdne = { v: [0, 0, 0], limit: null, limity: limity, smi: smi, naDoraz: naDoraz,
                          podlaha: [0, 0, 0], rozdeleni: limity.map(() => [0, 0, 0]) };
        if (limity.every(l => l == null)) return prazdne;
        const limit = limity.reduce((a, l) => a + (l || 0), 0);

        const limitT = [0, 1, 2].map(t => limity.reduce((a, l, i) => a + (smi[i][t] ? (l || 0) : 0), 0));
        const ut = rjUtoky();
        if (!limit) return Object.assign(prazdne, { limit: limit });
        const ceny = d.ceny;
        const zl = d.rozpocet && d.rozpocet.zl > 0 ? d.rozpocet.zl : Infinity;
        const mana = d.rozpocet && d.rozpocet.mana > 0 ? d.rozpocet.mana : Infinity;

        const D = rjDomyZdroju(d, limity, naDoraz);
        const domyZl = (n) => (zl === Infinity ? 0 : D.cena(D.rozloz(n)));
        const vejde = (v) => {
            const n = v[0] + v[1] + v[2];
            if (n > limit) return false;
            for (let t = 0; t < 3; t++) if (v[t] > limitT[t]) return false;
            const z = v[0] * ceny[0][0] + v[1] * ceny[1][0] + v[2] * ceny[2][0];
            const m = v[0] * ceny[0][1] + v[1] * ceny[1][1] + v[2] * ceny[2][1];

            return m <= mana && z + domyZl(n) <= zl;
        };

        const nejvic = (strop, f) => {
            let lo = 0, hi = strop;
            if (!vejde(f(0))) return -1;
            while (lo < hi) { const m = Math.ceil((lo + hi) / 2); if (vejde(f(m))) lo = m; else hi = m - 1; }
            return lo;
        };
        let nej = [0, 0, 0];
        if (vz[1] || vz[2]) {
            let nejUt = -1;
            for (let n3 = 0; n3 <= (vz[2] ? limit : 0); n3++) {
                const n2 = vz[1] ? nejvic(limit - n3, n => [0, n, n3]) : (vejde([0, 0, n3]) ? 0 : -1);
                if (n2 < 0) break;
                const u = n2 * ut[1] + n3 * ut[2];
                if (u > nejUt) { nejUt = u; nej = [0, n2, n3]; }
            }
        }
        if (vz[0]) {
            const n1 = nejvic(limit - nej[1] - nej[2], n => [n, nej[1], nej[2]]);
            nej[0] = Math.max(0, n1);
        }

        const podlaha = [0, 0, 0];
        d.zdroje.forEach((z, i) => {
            if (!naDoraz[i] || !limity[i]) return;
            const t = [0, 1, 2].filter(t => smi[i][t] && vz[t]).sort((a, b) => ut[b] - ut[a])[0];
            if (t != null) podlaha[t] += limity[i];
        });
        for (let t = 0; t < 3; t++) podlaha[t] = Math.min(podlaha[t], nej[t]);

        const rozloz = (v) => {
            const kusy = D.rozloz(v[0] + v[1] + v[2]);
            const a = rjRozdelVerb(v, kusy, smi, naDoraz);

            const zbyde = [0, 1, 2].map(t => v[t] - a.reduce((s, x) => s + x[t], 0));
            if (zbyde.some(n => n > 0)) {
                const b = rjRozdelVerb(zbyde, limity.map((l, i) => (l || 0) - a[i][0] - a[i][1] - a[i][2]), smi, naDoraz);
                b.forEach((x, i) => { for (let q = 0; q < 3; q++) a[i][q] += x[q]; });
            }
            return a;
        };
        const domyStrop = (v) => zl === Infinity ? Infinity
            : zl - (v[0] * ceny[0][0] + v[1] * ceny[1][0] + v[2] * ceny[2][0]);
        return { v: nej, limit: limit, limitT: limitT, limity: limity, smi: smi, naDoraz: naDoraz, podlaha: podlaha,

                 vejde: vejde,
                 cena: (v) => ({ zl: v[0] * ceny[0][0] + v[1] * ceny[1][0] + v[2] * ceny[2][0] + D.cena(D.rozloz(v[0] + v[1] + v[2])),
                                 mana: v[0] * ceny[0][1] + v[1] * ceny[1][1] + v[2] * ceny[2][1] }),
                 domyCena: (rec) => D.cena(rec.map(a => a[0] + a[1] + a[2])),
                 rozdeleni: rozloz(nej), rozloz: rozloz, domyStrop: domyStrop,
                 domyZl: (rec) => zl === Infinity ? 0 : D.cena(rec.map(a => a[0] + a[1] + a[2])) };
    }

    function rjDomyZdroju(d, limity, naDoraz) {
        const zdroje = d.zdroje || [];
        const sum = (a) => (a || [0, 0, 0]).reduce((s, n) => s + (parseInt(n, 10) || 0), 0);
        const pamet = zdroje.map(() => ({}));
        const cenaZdroje = (i, k) => {
            const z = zdroje[i] || {};
            if (!z.priv || z.priv.domu == null || !d.cenaDomu || k <= 0) return 0;
            if (k in pamet[i]) return pamet[i][k];
            const dokup = Math.max(0, Math.ceil((sum(z.doma) + sum(z.leti) + k) / (1 - d.rezerva) - 1e-9) - z.priv.domu);
            return (pamet[i][k] = dokup ? d.cenaDomu(z.priv.domu, dokup) : 0);
        };
        const lim = (i) => limity[i] || 0;
        const volno = zdroje.map((z, i) => {
            if (!z.priv || z.priv.domu == null) return lim(i);
            const k = Math.floor(z.priv.domu * (1 - d.rezerva) + 1e-9) - sum(z.doma) - sum(z.leti);
            return Math.max(0, Math.min(lim(i), k));
        });
        const rozloz = (n) => {
            const kusy = zdroje.map(() => 0);
            let zbyva = n;
            const dej = (i, k) => { k = Math.max(0, Math.min(k, zbyva, lim(i) - kusy[i])); kusy[i] += k; zbyva -= k; };
            zdroje.forEach((z, i) => { if (naDoraz && naDoraz[i]) dej(i, lim(i)); });
            zdroje.forEach((z, i) => dej(i, volno[i] - kusy[i]));
            while (zbyva > 0) {
                let nej = -1, nejC = Infinity;
                zdroje.forEach((z, i) => {
                    if (kusy[i] >= lim(i)) return;
                    const c = cenaZdroje(i, kusy[i] + 1) - cenaZdroje(i, kusy[i]);
                    if (c < nejC) { nejC = c; nej = i; }
                });
                if (nej < 0) break;
                dej(nej, 1);
            }
            return kusy;
        };
        const cena = (kusy) => kusy.reduce((s, k, i) => s + cenaZdroje(i, k), 0);
        return { rozloz: rozloz, cena: cena };
    }

    function rjNahoda(seed) {
        let a = seed >>> 0;
        return () => {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    const rjCil = (s) => cislo((s || {}).obr);
    const rjHlidaObranu = (P, st, H) => [].concat(st.den[0], st.den[1], st.den[2])
        .filter(x => P.sloty[x] && P.sloty[x].zem && rjCil(P.sloty[x]) > 0 && !(H && H[x] && H[x].u));

    const rjT3 = (s) => s && s.t3 !== '' && s.t3 != null ? cislo(s.t3) : null;

    function rjTrojky(P, st, H) {
        const out = {}, moje = st.den[0].filter(x => P.sloty[x] && P.sloty[x].zem && !(H && H[x] && H[x].u));
        const zdroje = {};
        moje.forEach(x => { if (rjT3(P.sloty[x]) != null) zdroje[st.zdroj(x)] = true; });
        moje.forEach(x => { if (zdroje[st.zdroj(x)]) out[x] = rjT3(P.sloty[x]) || 0; });
        return out;
    }

    function rjRychleHodnoceni(P, d, st, vaha) {
        const S = P.sloty, H = d.hotove || {}, ut = rjUtoky();
        const uA = ut[0], uB = ut[1], uC = ut[2], vA = vaha[0], vB = vaha[1], vC = vaha[2];
        const kroky = {}, dnes = [], dny = [];
        const pevne = (a) => (a || [0, 0, 0]).map(n => Math.max(0, parseInt(n, 10) || 0));
        const krok = (x, dd, sHrdinou, stavby) => {
            const pu = d.puNa(x, dd);

            return (kroky[x] = { slot: S[x], pu: pu ? pu.pu : null, hrdina: sHrdinou, postih: !!S[x].w, st: stavby,
                                 sila: [[], []], u: null, presuny: [], pred: null, ok: false, za: 0, zb: 0, zc: 0, a: 0, b: 0, c: 0 });
        };
        let hrdinaZ = st.den[0].filter(x => S[x] && S[x].zem && S[x].h)[0] || null;
        st.den[0].forEach(x => {
            const s = S[x];
            if (!s || !s.zem) return;
            const k = krok(x, 0, x === hrdinaZ, ((d.zdroje || [])[st.zdroj(x)] || {}).st), hx = H[x] || { pj: {} };
            k.u = hx.u ? pevne(s.u) : s.u;
            k.presuny.push(hx.p || !Array.isArray(s.p) ? pevne(s.p) : s.p);
            if ((d.pridavek || {})[x]) k.presuny.push(d.pridavek[x]);
            rjJinam(P, st, x).forEach(i => { const q = (s.pj || [])[i]; if (q) k.presuny.push(hx.pj[i] ? pevne(q) : q); });
            dnes.push(k);
        });
        for (let dd = 1; dd < st.dny; dd++) {
            const cile = st.den[dd].filter(y => kroky[st.pred[y]] && rjUtociDal(S[st.pred[y]]) && S[y] && S[y].zem);
            let hrdinaNovy = null;
            const utoky = cile.map(y => {
                const sHrdinou = hrdinaZ === st.pred[y] && !S[y].hz;
                if (sHrdinou) hrdinaNovy = y;
                const k = krok(y, dd, sHrdinou);
                k.pred = kroky[st.pred[y]];
                return k;
            });
            const preposilky = st.den[dd - 1].filter(x => kroky[x] && S[x].dal === 'presun').map(x => {
                const roz = (P.rozdel && P.rozdel[x]) || {};
                return { z: kroky[x], dane: cile.filter(y => Array.isArray(roz[y])).map(y => ({ k: kroky[y], v: roz[y] })),
                         zbytek: cile.filter(y => roz[y] === '*').map(y => kroky[y]) };
            });
            dny.push({ utoky: utoky, preposilky: preposilky });
            hrdinaZ = hrdinaNovy;
        }
        const out = { jine: 0, nestaci: 0, chybi: 0, chybiObr: 0, bezObr: 0, ztraty: 0, kroky: kroky };
        const hlidane = rjHlidaObranu(P, st, H).filter(x => kroky[x] && kroky[x].pu !== null).map(x => ({ k: kroky[x], cil: rjCil(S[x]) }));

        const boj = (k, a, b, c) => {
            const pu = k.pu;
            k.ok = false; k.za = k.zb = k.zc = 0;
            if (pu === null) return;
            const r = k.slot.r ? 1 : 0, zaklad = a * uA + b * uB + c * uC;
            let sila = k.sila[r][zaklad];
            if (sila === undefined) sila = k.sila[r][zaklad] = d.sila([a, b, c], k.hrdina, !!r, k.postih, k.st);
            let pa = a, pb = b, pc = c;
            if (sila > 0 && pu < 3 * sila) {
                const q = pu / sila;
                pa = Math.floor(a * q / 3); pb = Math.floor(b * q / 3); pc = Math.floor(c * q / 3);
            }
            out.ztraty += pa * vA + pb * vB + pc * vC;
            if (sila >= pu) { k.ok = true; k.za = a - pa; k.zb = b - pb; k.zc = c - pc; }
            else { out.nestaci++; out.chybi += pu - sila; }
        };
        const pridej = (k, a, b, c) => { if (k.ok) { k.a = k.za += a; k.b = k.zb += b; k.c = k.zc += c; } };
        return () => {
            out.jine = out.nestaci = out.chybi = out.chybiObr = out.bezObr = out.ztraty = 0;
            for (let i = 0; i < dnes.length; i++) {
                const k = dnes[i], u = k.u;
                boj(k, u[0], u[1], u[2]);
                if (k.ok) for (let j = 0; j < k.presuny.length; j++) { const p = k.presuny[j]; k.za += p[0]; k.zb += p[1]; k.zc += p[2]; }
                k.a = k.za; k.b = k.zb; k.c = k.zc;
            }
            for (let dd = 0; dd < dny.length; dd++) {
                const utoky = dny[dd].utoky, preposilky = dny[dd].preposilky;
                for (let i = 0; i < utoky.length; i++) {
                    const k = utoky[i], z = k.pred;
                    boj(k, z.za, z.zb, z.zc);
                    z.a = z.b = z.c = 0;
                    k.a = k.za; k.b = k.zb; k.c = k.zc;
                }
                for (let i = 0; i < preposilky.length; i++) {
                    const p = preposilky[i], z = p.z;
                    let a = z.za, b = z.zb, c = z.zc;
                    for (let j = 0; j < p.dane.length; j++) {
                        const v = p.dane[j].v;
                        a -= v[0]; b -= v[1]; c -= v[2];
                        pridej(p.dane[j].k, v[0], v[1], v[2]);
                    }
                    for (let j = 0; j < p.zbytek.length; j++) {
                        const qa = Math.max(0, a), qb = Math.max(0, b), qc = Math.max(0, c);
                        a -= qa; b -= qb; c -= qc;
                        pridej(p.zbytek[j], qa, qb, qc);
                    }
                    if (a < 0 || b < 0 || c < 0) out.jine++;
                    z.a = Math.max(0, a); z.b = Math.max(0, b); z.c = Math.max(0, c);
                }
            }

            for (let i = 0; i < hlidane.length; i++) {
                const k = hlidane[i].k, chybi = hlidane[i].cil - (k.ok ? d.obrana(k.za, k.zb, k.zc, k.hrdina) : 0);
                k.obrOk = chybi <= 0;
                if (chybi > 0) { out.chybiObr += chybi; out.bezObr++; }
            }
            return out;
        };
    }

    const rjJenDnes = (P, st) => Object.values(rjCileStruktury(P, st)).every(c => !c.length);

    function rjTabulkaZeme(utoky, mx, nejvic) {
        const NIC = 1e9, vrstvy = [];
        const strop = (t) => Math.min(mx[t], utoky.reduce((a, u) => a + u.bez.concat(u.zvlast || []).reduce((m, z) => Math.max(m, z[t]), 0), 0));
        const A = strop(1) + 1, B = strop(2) + 1;
        const nova = () => new Int32Array(A * B).fill(NIC);
        const pridej = (odkud, zpusoby, kam) => {
            for (let q = 0, i = 0; q < B; q++) for (let p = 0; p < A; p++, i++) {
                const t1 = odkud[i];
                if (t1 === NIC) continue;
                for (let z = 0; z < zpusoby.length; z++) {
                    const w = zpusoby[z], a = t1 + w[0], b = p + w[1], c = q + w[2];
                    if (b >= A || c >= B || a > mx[0] || a + b + c > nejvic) continue;
                    const j = c * A + b;
                    if (a < kam[j]) kam[j] = a;
                }
            }
        };
        const vrstva = function* (k) {
            if (vrstvy[k]) return;
            if (k > 0) yield* vrstva(k - 1);
            const L = [nova()];
            if (k === 0) L[0][0] = 0;
            for (let n = 0; n < utoky.length; n++) {
                L.push(nova());
                pridej(L[n], utoky[n].bez, L[n + 1]);
                if (k > 0 && utoky[n].zvlast) pridej(vrstvy[k - 1][n], utoky[n].zvlast, L[n + 1]);
                yield;
            }
            vrstvy[k] = L;
        };
        const konec = (k) => {
            const T = vrstvy[k][utoky.length], out = [];
            for (let i = 0; i < T.length; i++) if (T[i] !== NIC) out.push([T[i], i % A, (i / A) | 0]);
            return out;
        };
        const rozpis = (k, t) => {
            const out = { utoky: {}, zvlast: {} };
            let a = t[0], b = t[1], c = t[2];
            for (let n = utoky.length - 1; n >= 0; n--) {
                const zkus = (L, zpusoby) => (zpusoby || []).filter(w => b >= w[1] && c >= w[2]
                    && L[n][(c - w[2]) * A + b - w[1]] === a - w[0])[0];
                let w = zkus(vrstvy[k], utoky[n].bez), jinak = false;
                if (!w && k > 0) { w = zkus(vrstvy[k - 1], utoky[n].zvlast); jinak = true; }
                const x = utoky[n].x;
                if (jinak) { k--; out.zvlast[x] = true; }
                out.utoky[x] = w.slice();
                a -= w[0]; b -= w[1]; c -= w[2];
            }
            return out;
        };
        return { vrstva: vrstva, konec: konec, rozpis: rozpis };
    }

    function rjDnes(P, d, kb, vice) {
        const st = rjSt(P), S = P.sloty, H = d.hotove || {}, ut = rjUtoky(), ceny = d.ceny;
        const smi = kb.smi || rjSmiVerbZdroju(P.zdroje);
        const hrdina = st.den[0].filter(x => S[x] && S[x].zem && S[x].h)[0];
        const domy = {};
        const domyZl = (i, n) => {
            if (!n || !kb.domyCena) return 0;
            const k = i + '|' + n;
            return k in domy ? domy[k] : (domy[k] = kb.domyCena(P.zdroje.map((z, j) => j === i ? [n, 0, 0] : [0, 0, 0])));
        };
        const T3 = rjTrojky(P, st, H);
        let odch = 0;
        const hlida = (i) => Object.keys(T3).some(x => st.zdroj(x) === i);
        const zeme = P.zdroje.map((z, i) => ({
            hlida: hlida(i),
            i: i, doma: ((d.zdroje[i] || {}).doma || [0, 0, 0]).map(cislo), limit: (kb.limity || [])[i] || 0, smi: smi[i],

            silny: [0, 1, 2].filter(t => smi[i][t] && !(t === 2 && hlida(i))).sort((a, b) => ut[b] - ut[a])[0],
            utoky: vice ? vice.klice[i] : st.den[0].filter(x => S[x] && S[x].zem && st.zdroj(x) === i && !(H[x] && H[x].u))
        }));
        const soucet = (rec) => rec.reduce(rjSecti, [0, 0, 0]);
        const cenaZeme = (i, n) => ({ zl: n[0] * ceny[0][0] + n[1] * ceny[1][0] + n[2] * ceny[2][0] + domyZl(i, n[0] + n[1] + n[2]),
                                      mana: n[0] * ceny[0][1] + n[1] * ceny[1][1] + n[2] * ceny[2][1] });
        const cena = (rec) => rec.reduce((a, n, i) => { const c = cenaZeme(i, n); return { zl: a.zl + c.zl, mana: a.mana + c.mana }; }, { zl: 0, mana: 0 });

        const sily = {};

        const obranaPo = (u, x, pu, s) => { const q = rjZtraty(u, s, pu); return d.obrana(u[0] - q[0], u[1] - q[1], u[2] - q[2], x === hrdina); };
        const zpusoby = (x, r, mx, sleva, bezObr) => {
            const pu = d.puNa(x, 0), cil = pu ? pu.pu - (sleva || 0) : 0, cilObr = bezObr ? 0 : rjCil(S[x]);
            if (!(cil > 0)) return [[0, 0, 0]];
            const pam = sily[x + r] = sily[x + r] || [], stavby = (d.zdroje[st.zdroj(x)] || {}).st;
            const sila = (u) => {
                const zaklad = u[0] * ut[0] + u[1] * ut[1] + u[2] * ut[2];
                return pam[zaklad] !== undefined ? pam[zaklad] : (pam[zaklad] = d.sila(u, x === hrdina, r, !!S[x].w, stavby));
            };
            const out = [];
            for (let c = 0; c <= mx[2]; c++) {
                for (let b = 0; b <= mx[1]; b++) {
                    let a = rjKolikJesteTreba(0, [0, b, c], cil, sila);
                    if (cilObr && a != null && a <= mx[0]) {

                        if (obranaPo([mx[0], b, c], x, cil, sila([mx[0], b, c])) < cilObr) a = null;
                        else a += rjKolikJesteTreba(0, [a, b, c], cilObr, u => obranaPo(u, x, cil, sila(u)));
                    }
                    if (a != null && a <= mx[0]) out.push([a, b, c]);
                    if (a === 0) { if (b === 0) return out; break; }
                }
            }
            return out;
        };

        const zpusobyT = (x, r, mx, bezObr, vedle) => {
            const pu = d.puNa(x, 0), cil = pu ? pu.pu : 0, cilObr = bezObr ? 0 : rjCil(S[x]);
            if (!(cil > 0) || !(ut[0] > 0)) return [[0, 0, 0, 0]];
            const pam = sily[x + r] = sily[x + r] || [], stavby = (d.zdroje[st.zdroj(x)] || {}).st, stret = rjStret(P, x);
            const sila = (z) => pam[z] !== undefined ? pam[z] : (pam[z] = d.silaSouctu(z, x === hrdina, r, !!S[x].w, stavby));
            const padne = (c, z) => rjZtraty([c, 0, 0], sila(z), cil)[0];
            const nejmin = (c, l) => {
                let hi = 1;
                const jde = (z) => sila(z) >= cil && padne(c, z) <= l;
                while (!jde(hi)) { hi *= 2; if (hi > 1e7) return null; }
                let lo = 0;
                while (lo < hi) { const m = (lo + hi) >> 1; if (jde(m)) hi = m; else lo = m + 1; }
                return lo;
            };
            const nej = new Map(), od = Math.max(0, T3[x] - (vedle || 0)), po = T3[x] + (vedle || 0);
            for (let c = 0; c <= Math.min(mx[2], Math.ceil(po * 1.5) + 1); c++) for (let l = 0; l <= Math.floor(c / 3); l++) {
                if (c - l > po) continue;
                const soucet = nejmin(c, l);
                if (soucet == null) continue;
                for (let b = 0; b <= mx[1]; b++) {
                    let a = Math.max(0, Math.ceil((soucet - b * ut[1] - c * ut[2]) / ut[0]));
                    if (a > mx[0]) continue;
                    const z = (n) => n * ut[0] + b * ut[1] + c * ut[2];
                    for (let cele = Math.max(od, c - l); cele <= po; cele++) {
                        let q = a;
                        if (cilObr) {
                            const ob = (n) => { const p = rjZtraty([n, b, 0], sila(z(n)), cil); return d.obrana(n - p[0], b - p[1], cele, x === hrdina); };
                            if (ob(mx[0]) < cilObr) continue;
                            let hi = mx[0];
                            while (q < hi) { const m = (q + hi) >> 1; if (ob(m) >= cilObr) hi = m; else q = m + 1; }
                        }
                        const y = cele - (c - padne(c, z(q)));
                        if (y < 0 || (stret && y > 0) || c + y > mx[2]) continue;
                        const k = b * 1e5 + c + y, o = nej.get(k);
                        if (!o || q < o[0]) nej.set(k, [q, b, c + y, y]);
                    }
                }
            }
            return Array.from(nej.values());
        };

        const tabulky = {};
        const tabulka = (z, zvlast) => {
            const k = z.i + '|' + zvlast + '|' + odch;
            if (tabulky[k]) return tabulky[k];
            const mx = [0, 1, 2].map(t => z.doma[t] + (z.smi[t] ? z.limit : 0));
            if (vice) {
                return (tabulky[k] = rjTabulkaZeme(z.utoky.map(x => ({ x: x, bez: vice.zpusoby(x), zvlast: null })),
                    mx, z.doma[0] + z.doma[1] + z.doma[2] + z.limit));
            }
            if (z.hlida && typeof zvlast !== 'number') {
                return (tabulky[k] = rjTabulkaZeme(z.utoky.map(x => ({ x: x, bez: zpusobyT(x, zvlast !== 'rytir', mx),
                    zvlast: zvlast === 'rytir' ? zpusobyT(x, true, mx) : zvlast === 'obrana' && rjCil(S[x]) ? zpusobyT(x, true, mx, true)
                        : zvlast === 'trojky' ? zpusobyT(x, true, mx, true, odch) : null })),
                    mx, z.doma[0] + z.doma[1] + z.doma[2] + z.limit));
            }
            return (tabulky[k] = rjTabulkaZeme(z.utoky.map(x => ({ x: x, bez: zpusoby(x, zvlast !== 'rytir', mx, 0, typeof zvlast === 'number'),
                zvlast: zvlast === 'rytir' ? zpusoby(x, true, mx) : zvlast === 'obrana' || zvlast === 'trojky' ? (rjCil(S[x]) ? zpusoby(x, true, mx, 0, true) : null)
                    : zvlast != null ? zpusoby(x, true, mx, zvlast, true) : null })),
                mx, z.doma[0] + z.doma[1] + z.doma[2] + z.limit));
        };

        const moznosti = (z, tab, k, naplnit) => {
            const out = [], plno = [0, 0, 0];
            if (z.hlida) naplnit = false;
            if (naplnit && z.silny != null) plno[z.silny] = z.limit;
            tab.konec(k).forEach(t => {
                const n = [0, 1, 2].map(j => Math.max(0, t[j] - z.doma[j]));
                if (n[0] + n[1] + n[2] > z.limit || n.some((m, j) => m > 0 && !z.smi[j])) return;
                if (!naplnit) out.push({ n: n, t: t });
                else if (!out.length && n.every((m, j) => m <= plno[j])) out.push({ n: plno, t: t });
            });
            return out;
        };

        const vyber = function* (cil, strop, zvlast, doraz) {
            const poradi = { ks: [0, 1, 2], zl: [1, 2, 0], mana: [2, 1, 0] }[cil];
            const mez = [Infinity, (strop || {}).zl || Infinity, (strop || {}).mana || Infinity];
            const hlidat = poradi.filter((j, q) => q === 0 || mez[j] < Infinity);
            const driv = (a, b) => (a.m[poradi[0]] - b.m[poradi[0]]) || (a.m[poradi[1]] - b.m[poradi[1]]) || (a.m[poradi[2]] - b.m[poradi[2]]);

            const orez = (pole) => {
                const sita = new Map(), out = [];
                pole.forEach(q => {
                    if (q.m[0] > mez[0] || q.m[1] > mez[1] || q.m[2] > mez[2]) return;
                    const k = hlidat.length === 1 ? 0 : hlidat.length === 2 ? q.m[hlidat[0]] : q.m[0] * 1e7 + q.m[1];
                    const o = sita.get(k);

                    const lepsi = !o || (hlidat.length === 3 ? q.m[2] < o.m[2] : driv(q, o) < 0
                        && (hlidat.length < 2 || q.m[hlidat[1]] <= o.m[hlidat[1]])) || (hlidat.length === 2 && q.m[hlidat[1]] < o.m[hlidat[1]]);
                    if (lepsi) sita.set(k, q);
                });
                Array.from(sita.values()).sort(driv).forEach(q => { if (!out.some(o => hlidat.every(j => o.m[j] <= q.m[j]))) out.push(q); });
                return out;
            };
            const nejvic = zvlast != null ? zeme.reduce((a, z) => a + z.utoky.length, 0) : 0;
            for (let k = 0; k <= nejvic; k++) {

                let volby = [[{ m: [0, 0, 0], v: [] }]];
                for (const z of zeme) {
                    const tab = tabulka(z, zvlast), moje = [];
                    for (let q = 0; q <= Math.min(k, z.utoky.length); q++) {
                        yield* tab.vrstva(q);
                        moje[q] = orez(moznosti(z, tab, q, (doraz || [])[z.i]).map(o => {
                            const c = cenaZeme(z.i, o.n);

                            const trojek = z.hlida && cil === 'ks' ? o.t[2] * 1e5 : 0;
                            return { m: [o.n[0] + o.n[1] + o.n[2] + trojek, c.zl, c.mana], n: o.n, t: o.t, k: q };
                        }));
                    }
                    const dalsi = [];
                    for (let a = 0; a <= k; a++) {
                        const pole = [];
                        moje.forEach((m, q) => (volby[a - q] || []).forEach(x => m.forEach(y => pole.push({
                            m: [x.m[0] + y.m[0], x.m[1] + y.m[1], x.m[2] + y.m[2]], v: x.v.concat([y]) }))));
                        dalsi[a] = orez(pole);
                    }
                    volby = dalsi;
                    yield;
                }
                const nej = (volby[k] || [])[0];
                if (!nej) continue;
                const out = { rec: nej.v.map(y => y.n.slice()), utoky: {}, zvlast: {} };
                zeme.forEach((z, i) => {
                    const r = tabulka(z, zvlast).rozpis(nej.v[i].k, nej.v[i].t);
                    Object.assign(out.utoky, r.utoky); Object.assign(out.zvlast, r.zvlast);
                });
                return out;
            }
            return null;
        };

        const dosyp = (rec, strop, stupne, napred) => {
            const c = cena(rec), kusu = rec.map(n => n[0] + n[1] + n[2]);
            stupne.forEach(t => {
                for (;;) {
                    let nej = -1, nejC = null;
                    zeme.forEach((z, i) => {
                        if (!z.utoky.length || !z.smi[t] || (t === 2 && z.hlida) || kusu[i] >= z.limit) return;
                        const k = [(napred || [])[i] ? 0 : 1, domyZl(i, kusu[i] + 1) - domyZl(i, kusu[i])];
                        if (!nejC || rjLexMensi(k, nejC)) { nejC = k; nej = i; }
                    });
                    if (nej < 0) break;
                    const zl = c.zl + ceny[t][0] + nejC[1], mana = c.mana + ceny[t][1];
                    if (strop && (zl > (strop.zl || Infinity) || mana > (strop.mana || Infinity))) break;
                    c.zl = zl; c.mana = mana; rec[nej][t]++; kusu[nej]++;
                }
            });
            return rec;
        };

        const chybi = function* () {
            const out = [];
            for (const z of zeme) {
                const projde = function* (t, n) {
                    const doma = z.doma.slice(); doma[t] += n;
                    const z2 = Object.assign({}, z, { doma: doma }), mx = [0, 1, 2].map(j => doma[j] + (z.smi[j] ? z.limit : 0));
                    const tab = rjTabulkaZeme(z.utoky.map(x => ({ x: x, bez: z.hlida ? zpusobyT(x, true, mx) : zpusoby(x, true, mx), zvlast: null })), mx, doma[0] + doma[1] + doma[2] + z.limit);
                    yield* tab.vrstva(0);
                    return moznosti(z2, tab, 0, false).length > 0;
                };
                if (yield* projde(0, 0)) continue;
                const stupne = [0, 1, 2].filter(t => z.smi[t] && !(t === 2 && z.hlida));
                for (const t of stupne.length ? stupne : [0]) {
                    let lo = 1, hi = RJ_STROP_POSILY;
                    if (!(yield* projde(t, hi))) { out.push({ zi: z.i, t: t, n: null }); continue; }
                    while (lo < hi) { const m = (lo + hi) >> 1; if (yield* projde(t, m)) hi = m; else lo = m + 1; }
                    out.push({ zi: z.i, t: t, n: lo });
                }
            }
            return out;
        };

        const vyberNejmensiZlo = function* (cil, strop, doraz) {
            const pocet = (s) => Object.keys(s.zvlast).length;
            let hi = zeme.reduce((m, z) => z.utoky.reduce((a, x) => Math.max(a, (d.puNa(x, 0) || { pu: 0 }).pu), m), 0), lo = 1;
            let nej = yield* vyber(cil, strop, hi, doraz);
            if (!nej) return null;
            while (lo < hi) {
                const m = (lo + hi) >> 1, s = yield* vyber(cil, strop, m, doraz);
                if (s && pocet(s) <= pocet(nej)) { nej = s; hi = m; } else lo = m + 1;
            }
            return nej;
        };

        const vyberTrojek = function* (cil, strop) {
            const zkus = function* (n) { odch = n; try { return yield* vyber(cil, strop, 'trojky', null); } finally { odch = 0; } };
            let hi = Math.max.apply(null, Object.keys(T3).map(x => Math.max(T3[x], ((d.puNa(x, 0) || {}).pu || 0) / Math.max(1, ut[2]) + 2)).concat(1)) | 0, lo = 0;
            const pocet = (s) => Object.keys(s.zvlast).length;
            let nej = yield* zkus(hi);
            if (!nej) return null;
            while (lo < hi) { const m = (lo + hi) >> 1, s = yield* zkus(m); if (s && pocet(s) <= pocet(nej)) { nej = s; hi = m; } else lo = m + 1; }
            return nej;
        };
        return { trojky: T3, vyberTrojek: vyberTrojek, zeme: zeme, vyber: vyber, vyberNejmensiZlo: vyberNejmensiZlo, dosyp: dosyp, chybi: chybi, soucet: soucet, cena: cena };
    }

    const rjBezRozpoctu = (d) => Object.assign({}, d, { rozpocet: null });

    const rjStropRozpoctu = (d) => {
        const r = d.rozpocet || {}, zl = r.zl > 0 ? r.zl : Infinity, mana = r.mana > 0 ? r.mana : Infinity;
        return zl < Infinity || mana < Infinity ? { zl: zl, mana: mana } : null;
    };

    function* rjPresnyVerb(P, d, vz, co) {
        const kb = rjKolikVerbovat(rjBezRozpoctu(d), vz), D = rjDnes(P, d, kb), ut = rjUtoky();
        const strop = rjStropRozpoctu(d), cil = co || 'ks', zvlast = P.omezRytire ? 'rytir' : null;
        const vsude = D.zeme.map(() => true), doraz = P.maxVerb ? vsude : (d.naDoraz || []);
        const silne = [0, 1, 2].filter(t => vz[t]).sort((a, b) => ut[b] - ut[a]);
        let naDoraz = d.naDoraz || [], chybiZdroje = null;
        let sel = yield* D.vyber(cil, strop, zvlast, doraz);
        if (!sel && doraz.some(Boolean)) {
            sel = yield* D.vyber(cil, strop, zvlast, null);
            if (sel) {
                naDoraz = [];
                if (P.maxVerb) D.dosyp(sel.rec, strop, silne);
                else D.zeme.forEach((z, i) => { if (doraz[i]) D.dosyp(sel.rec, strop, silne.filter(t => z.smi[t]).slice(0, 1), doraz); });
            }
        }
        const vyslo = !!sel;
        if (!sel) {
            naDoraz = [];
            if (strop) {

                const roz = ['zl', 'mana'].filter(c => strop[c] < Infinity);
                for (const c of roz) {
                    const s = yield* D.vyber(c, null, null, null);
                    if (!s) break;
                    const ce = D.cena(s.rec), pres = roz.map(q => [q, ce[q] - strop[q]]).filter(q => q[1] > 0);
                    const mira = Math.max.apply(null, pres.map(q => q[1] / strop[q[0]]));
                    if (pres.length && (!chybiZdroje || mira < chybiZdroje.mira)) chybiZdroje = { mira: mira, v: D.soucet(s.rec), cena: ce, pres: pres };
                }
            }

            const jenObr = rjHlidaObranu(P, rjSt(P), d.hotove).length ? yield* D.vyber(cil, strop, 'obrana', null) : null;
            if (jenObr) {
                sel = jenObr;
                const q = strop && !(strop.zl < Infinity) ? 1 : 0, ob = [1, 2, 3].map(t => UnitStats[rjRasa()][t].defence);
                const naBod = (t) => ob[t] > 0 ? (d.ceny[t][q] || 0) / ob[t] : Infinity;
                D.dosyp(sel.rec, strop, silne.slice().sort((a, b) => (naBod(a) - naBod(b)) || (ob[b] - ob[a])), D.zeme.map(z => z.utoky.some(x => sel.zvlast[x])));
            }
            const vedle = !sel && Object.keys(D.trojky).length ? yield* D.vyberTrojek(cil, strop) : null;
            if (vedle) sel = vedle;
            if (!sel) sel = yield* D.vyberNejmensiZlo(cil, strop, strop ? null : vsude);
            if (!sel) return null;
            if (strop && !jenObr && !vedle) {

                const q = strop.zl < Infinity ? 0 : 1, naBod = (t) => d.ceny[t][q] / ut[t];
                D.dosyp(sel.rec, strop, silne.slice().sort((a, b) => naBod(a) - naBod(b)), D.zeme.map(z => z.utoky.some(x => sel.zvlast[x])));
            }
        }
        const v = D.soucet(sel.rec), kx = rjKolikVerbovat(naDoraz === d.naDoraz ? d : Object.assign({}, d, { naDoraz: naDoraz }), vz);
        const kv = Object.assign({}, kx, { v: v, rozdeleni: sel.rec, plan: { utoky: sel.utoky, nevysle: vyslo ? {} : sel.zvlast }, max: null });
        if (vyslo && !P.maxVerb) {
            if (co) {

                const domy = kb.domyCena ? kb.domyCena(sel.rec) : 0;
                if (co === 'zl' && kb.domyCena) { kv.domyZl = kb.domyCena; kv.domyStrop = () => domy; }
                kv.uspora = co;
            } else {
                const plny = strop ? D.soucet(D.dosyp(sel.rec.map(n => n.slice()), strop, silne)) : kb.v;
                if (v.some((n, t) => n < plny[t])) kv.max = plny;
            }
        }
        if (!vyslo) { kv.nevyslo = true; kv.chybiZdroje = chybiZdroje; }
        let R = null;
        if (P.omezRytire) {
            R = {};
            Object.keys(P.sloty).forEach(x => { if (P.sloty[x].zem) R[x] = !vyslo || !!sel.zvlast[x]; });
        }
        return { kv: kv, R: R, D: D, vyslo: vyslo, strop: strop };
    }

    const rjCenaRytire = (dd) => (dd === 0 ? 1e6 : 0) + 1e4 + (dd === 1 ? 1e2 : dd === 2 ? 1 : 0);
    const RJ_VICE_MS = 4000;

    function rjUmiViceDnu(P, d, st) {
        const S = P.sloty, cile = rjCileStruktury(P, st);
        if (rjJenDnes(P, st) || P.maxVerb || (d.naDoraz || []).some(Boolean)) return false;
        if (rjHlidaObranu(P, st, d.hotove).length || Object.keys(rjTrojky(P, st, d.hotove)).length) return false;
        if (P.zdroje.some(z => z.jinam) || Object.keys(d.hotove || {}).length) return false;
        if (st.den[0].filter(x => S[x] && S[x].zem && S[x].h).length > 1) return false;
        const kroky = st.den[0].filter(x => S[x] && S[x].zem).map(x => [x, 0]);
        [1, 2].forEach(dd => (cile[dd] || []).forEach(y => kroky.push([y, dd])));
        return kroky.every(([x, dd]) => (d.puNa(x, dd) || {}).pu > 0) && rjUtoky().every(u => u > 0);
    }

    function rjViceDnu(P, d, omez) {
        const st = rjSt(P), S = P.sloty, ut = rjUtoky(), cile = rjCileStruktury(P, st), sHrdinou = rjHrdinaKroky(P, st);
        const soucet = (v) => v[0] * ut[0] + v[1] * ut[1] + v[2] * ut[2];
        const plus = rjSecti, minus = rjOdecti, max2 = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];
        const min2 = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
        const mensi = (a, b) => a[0] <= b[0] && a[1] <= b[1] && a[2] <= b[2];

        const krok = (x, dd, bez) => {
            const pu = d.puNa(x, dd).pu, stavby = dd ? undefined : (d.zdroje[st.zdroj(x)] || {}).st, h = sHrdinou.indexOf(x) > -1, pam = [];
            const sila = (z) => pam[z] !== undefined ? pam[z] : (pam[z] = d.silaSouctu(z, h, !bez, !!S[x].w, stavby));
            let nej = 1;
            while (sila(nej) < pu) nej++;
            return { x: x, dd: dd, nej: nej, ztraty: (v) => rjZtraty(v, sila(soucet(v)), pu) };
        };
        const retez = (x) => {
            const out = [krok(x, 0)];
            for (let dd = 1, y = st.dalsi[x]; dd < st.dny && y && (cile[dd] || []).indexOf(y) > -1; dd++, y = st.dalsi[y]) out.push(krok(y, dd));
            return out;
        };
        const vsechny = st.den[0].filter(x => S[x] && S[x].zem);
        const retezy = {}; vsechny.forEach(x => { retezy[x] = retez(x); });

        const varianty = (kroky) => {
            if (omez.rytiri == null) return [{ kroky: kroky, k: 0, r: {} }];
            const bez = kroky.map(q => krok(q.x, q.dd, true)), out = [];
            for (let m = 0; m < 1 << kroky.length; m++) {
                const v = { kroky: kroky.map((q, i) => m >> i & 1 ? q : bez[i]), k: 0, r: {} };
                kroky.forEach((q, i) => { v.r[q.x] = !!(m >> i & 1); if (m >> i & 1) v.k += rjCenaRytire(q.dd); });
                if (v.k <= omez.rytiri) out.push(v);
            }
            return out.sort((a, b) => a.k - b.k);
        };

        const skupina = {}, klice = P.zdroje.map(() => []);
        P.zdroje.forEach((zz, i) => {
            const moje = vsechny.filter(x => st.zdroj(x) === i);
            const cileP = moje.filter(x => retezy[x].length === 3 && !rjStret(P, retezy[x][1].x));
            const podle = {};
            moje.filter(x => st.dny === 3 && S[x].dal === 'presun').forEach(x => {
                const kam = cileP.filter(c => rjDojde(rjJdeZKroku(P, x, retezy[c][1].x, d.jde)));

                const k = rjStret(P, x) + kam.join();
                if (kam.length) (podle[k] = podle[k] || { z: [], kam: kam, stret: rjStret(P, x) }).z.push(x);
            });

            const nej = Object.values(podle).sort((a, b) => b.kam.length - a.kam.length || b.z.length - a.z.length)[0];
            const ve = nej ? nej.z.concat(nej.kam) : [];
            if (nej) { skupina[nej.z[0] + '+'] = nej; klice[i].push(nej.z[0] + '+'); }
            moje.forEach(x => { if (ve.indexOf(x) < 0) klice[i].push(x); });
        });

        const vPreposilce = {};
        Object.values(skupina).forEach(g => g.z.forEach(x => { vPreposilce[x] = true; }));
        const KS = [1, 1, 1], skutecne = {};
        const odhad = (x, c, mx) => skutecne[x] && skutecne[x].has(c) ? skutecne[x].get(c) : vPreposilce[x] ? 0 : Math.max.apply(null, retezy[x].map(k => k.nej))
            * Math.min.apply(null, [0, 1, 2].map(q => mx[q] > 0 ? c[q] / ut[q] : Infinity));
        const krat = (c, v) => c[0] * v[0] + c[1] * v[1] + c[2] * v[2];
        const stropy = (x) => {
            const i = st.zdroj(x), jinde = (c, kde) => kde.reduce((s, y) => y === x ? s : s + odhad(y, c, omez.mx[st.zdroj(y)]), 0);
            return [{ c: KS, max: omez.limit[i] + krat(KS, omez.doma[i]) - jinde(KS, vsechny.filter(y => st.zdroj(y) === i)) }]
                .concat(omez.miry.map(m => ({ c: m.c, max: m.max + omez.doma.reduce((s, v) => s + krat(m.c, v), 0) - jinde(m.c, vsechny) })));
        };
        const zapamatuj = (x, vojska) => {
            skutecne[x] = new Map([KS].concat(omez.miry.map(m => m.c)).map(c => [c, vojska.reduce((m, v) => Math.min(m, krat(c, v)), Infinity)]));
        };

        const nejvicA = (M, S0) => {
            const pam = new Int32Array((M[1] + 1) * (M[2] + 1)).fill(-2);
            return (b, c) => {
                if (b > M[1] || c > M[2]) return -1;
                const k = c * (M[1] + 1) + b;
                if (pam[k] !== -2) return pam[k];
                let a = M[0];
                S0.forEach(q => { const z = q.max - q.c[1] * b - q.c[2] * c + 1e-6; a = z < 0 ? -1 : q.c[0] > 0 ? Math.min(a, Math.floor(z / q.c[0])) : a; });
                return (pam[k] = a);
            };
        };
        const zacatek = performance.now();
        const hlidej = () => { if (performance.now() - zacatek > RJ_VICE_MS) throw RJ_VICE_MS; };

        const meze = (kroky, mx) => [0, 1, 2].map(t => {
            for (let n = 1; n < mx[t]; n++) {
                let v = [0, 0, 0]; v[t] = n;
                if (kroky.every(k => { if (soucet(v) < k.nej) return false; v = minus(v, k.ztraty(v)); return true; })) return n;
            }
            return mx[t];
        });

        const beze = (k, mx) => [0, 1, 2].map(t => {
            for (let n = 1; n < mx[t]; n++) { const v = [0, 0, 0]; v[t] = n; if (soucet(v) >= k.nej && !k.ztraty(v)[t]) return n; }
            return mx[t];
        });
        const projdi = function* (M, A, f, od) {
            const o = od || [0, 0, 0];
            for (let c = o[2]; c <= M[2]; c++) { for (let b = o[1]; b <= M[1]; b++) for (let a = o[0], n = A(b, c); a <= n; a++) f(a, b, c); hlidej(); yield; }
        };

        const utoky = function* (k, M, A, od) {
            const podle = new Map();
            let pred = '';
            yield* projdi(M, A, (a, b, c) => {
                if (a === (od ? od[0] : 0)) pred = '';
                const u = [a, b, c];
                if (soucet(u) < k.nej) return;
                const l = k.ztraty(u), kl = l.join();
                if (kl === pred) return;
                pred = kl;
                const m = podle.get(kl) || podle.set(kl, []).get(kl);
                if (!m.some(o => mensi(o.u, u))) m.push({ u: u, l: l });
            }, od);
            const vse = [].concat.apply([], Array.from(podle.values())).sort((p, q) => (p.u[0] + p.u[1] + p.u[2] + p.l[0] + p.l[1] + p.l[2]) - (q.u[0] + q.u[1] + q.u[2] + q.l[0] + q.l[1] + q.l[2]));
            const out = [];
            for (let i = 0; i < vse.length; i++) {
                const o = vse[i];
                if (!out.some(p => mensi(p.u, o.u) && mensi(p.l, o.l))) out.push(o);
                if (i % 200 === 199) { hlidej(); yield; }
            }
            return out;
        };

        const tabulka = () => {
            const m = new Map();
            return {
                dej: (v, jak, k) => { const q = (k * 512 + v[1]) * 512 + v[2], o = m.get(q); if (!o || v[0] < o.v[0]) m.set(q, { v: v, jak: jak, k: k }); },
                konec: () => {
                    const out = [];
                    Array.from(m.values()).sort((p, q) => p.k - q.k || (p.v[1] + p.v[2]) - (q.v[1] + q.v[2]) || p.v[0] - q.v[0])
                        .forEach(o => { if (!out.some(p => mensi(p.v, o.v))) out.push(o); });
                    return out;
                }
            };
        };

        const jeden = function* (x, mx) {
            const T = tabulka();
            for (const q of varianty(retezy[x])) yield* jedenS(x, mx, q, T);
            return T.konec();
        };
        const jedenS = function* (x, mx, varianta, T) {
            const kroky = varianta.kroky, k0 = varianta.k, r = varianta.r, M = meze(kroky, mx), nejA = nejvicA(M, stropy(x));
            const zitra = (v) => {
                for (let i = 1; i < kroky.length; i++) { if (soucet(v) < kroky[i].nej) return false; v = minus(v, kroky[i].ztraty(v)); }
                return true;
            };
            if (rjStret(P, x)) {
                yield* projdi(M, nejA, (a, b, c) => { const v = [a, b, c]; if (soucet(v) >= kroky[0].nej && zitra(minus(v, kroky[0].ztraty(v)))) T.dej(v, { u: v, r: r }, k0); });
                return;
            }

            const A = M[0] + 1, B = M[1] + 1, dal = new Int16Array(A * B * (M[2] + 1)).fill(-1);
            for (let c = 0; c <= M[2]; c++) {
                for (let b = 0; b <= M[1]; b++) for (let a = nejA(b, c), n = -1; a >= 0; a--) {
                    if (zitra([a, b, c])) n = a;
                    dal[(c * B + b) * A + a] = n;
                }
                hlidej(); yield;
            }
            const dnes = yield* utoky(kroky[0], M, nejA);
            for (const o of dnes) {
                const z = minus(o.u, o.l);
                for (let c = z[2]; c + o.l[2] <= M[2]; c++) for (let b = z[1]; b + o.l[1] <= M[1]; b++) {
                    const a = dal[(c * B + b) * A + z[0]];
                    if (a >= 0 && a + o.l[0] <= nejA(b + o.l[1], c + o.l[2])) T.dej([a + o.l[0], b + o.l[1], c + o.l[2]], { u: o.u, r: r }, k0);
                }
                hlidej(); yield;
            }
        };

        const spolu = function* (sk, mx) {

            const stropSk = () => stropy(sk.z[0]).map(q => ({ c: q.c, max: q.max + sk.kam.reduce((s, x) => s + odhad(x, q.c, mx), 0) }));
            let D = [{ u: {}, po: {}, r: {}, k: 0, l: [0, 0, 0], z: [0, 0, 0] }];
            for (const x of sk.z) {
              const nove = [];
              for (const q of varianty([retezy[x][0]])) {
                const k0 = q.kroky[0], Mx = beze(k0, mx);
                let moje;
                if (!sk.stret) moje = yield* utoky(k0, Mx, nejvicA(Mx, stropSk()));
                else {
                    const podle = new Map();
                    yield* projdi(mx, nejvicA(mx, stropSk()), (a, b, c) => {
                        const u = [a, b, c];
                        if (soucet(u) < k0.nej) return;
                        const l = k0.ztraty(u), k = minus(u, l).join(), o = podle.get(k);
                        if (!o || mensi(u, o.u)) podle.set(k, { u: u, l: l });
                    });
                    moje = Array.from(podle.values());
                }
                D.forEach(p => moje.forEach(o => {
                    const u = Object.assign({}, p.u), po = Object.assign({}, p.po), zbyde = minus(o.u, o.l);
                    u[x] = o.u; po[x] = zbyde;
                    nove.push({ u: u, po: po, r: Object.assign({}, p.r, q.r), k: p.k + q.k, l: plus(p.l, o.l), z: plus(p.z, zbyde) });
                }));
                hlidej(); yield;
              }
              const horsi = (p, o) => p.k <= o.k && mensi(p.l, o.l) && mensi(p.z, o.z);
              D = sk.stret ? nove : nove.filter((o, i) => !nove.some((p, j) => j !== i && horsi(p, o) && (j < i || !horsi(o, p))));
              hlidej(); yield;
            }
            const strop = D.reduce((m, o) => max2(m, o.z), [0, 0, 0]);
            const orez = function* (pole) {
                const out = [];

                const lepsi = sk.stret ? (p, o) => p.k <= o.k && mensi(p.w, o.w) && mensi(p.v, o.v) : (p, o) => p.k <= o.k && mensi(p.s, o.s) && mensi(o.w, p.w);
                if (sk.stret) pole.forEach(o => { o.v = minus(o.s, o.w); });
                pole.sort((p, q) => (p.s[0] + p.s[1] + p.s[2]) - (q.s[0] + q.s[1] + q.s[2]) || p.k - q.k || (q.w[0] + q.w[1] + q.w[2]) - (p.w[0] + p.w[1] + p.w[2]));
                for (let i = 0; i < pole.length; i++) {
                    if (!out.some(p => lepsi(p, pole[i]))) out.push(pole[i]);
                    if (i % 200 === 199) { hlidej(); yield; }
                }
                return out;
            };
            zapamatuj(sk.z[0], D.map(o => o.l));
            const volby = {};
            for (const x of sk.kam) {
              volby[x] = [];
              for (const varianta of varianty(retezy[x])) {
                const kroky = varianta.kroky, k0 = varianta.k, M = meze(kroky, mx), nej = new Map(), nejA = nejvicA(M, stropy(x));

                const nejS = nejvicA(min2(mx, plus(M, strop)), stropy(x));
                const dej = (s, w, jak) => {
                    if (s[0] > nejS(s[1], s[2]) || !mensi(s, mx) || (sk.stret && !mensi(w, strop))) return;
                    const q = min2(w, strop), k = (((s[1] * 512 + s[2]) * 512 + q[0]) * 512 + q[1]) * 512 + q[2], o = nej.get(k);
                    if (!o || s[0] < o.s[0]) nej.set(k, { s: s, w: q, k: k0, c: [jak] });
                };

                const cil = [];
                for (let c = 0; c <= M[2]; c++) for (let b = 0; b <= M[1]; b++) {
                    const a = Math.max(0, Math.ceil((kroky[2].nej - b * ut[1] - c * ut[2]) / ut[0]));
                    if (a <= nejA(b, c)) cil.push([a, b, c]);
                    if (a === 0) break;
                }

                const zitra = (X, ls) => {
                    if (soucet(X) < kroky[1].nej) return;
                    const po = minus(X, kroky[1].ztraty(X)), uz = new Set();
                    cil.forEach(f => {
                        const w = [Math.max(0, f[0] - po[0]), Math.max(0, f[1] - po[1]), Math.max(0, f[2] - po[2])], k = (w[0] * 512 + w[1]) * 512 + w[2];
                        if (uz.has(k)) return;
                        uz.add(k);
                        ls.forEach(o => { const v = plus(X, o.l); dej(plus(v, w), w, { x: x, u: o.u, v: v, w: w, r: varianta.r }); });
                    });
                };
                if (rjStret(P, x)) yield* projdi(M, nejA, (a, b, c) => { const v = [a, b, c]; if (soucet(v) >= kroky[0].nej) { const l = kroky[0].ztraty(v); zitra(minus(v, l), [{ u: v, l: l }]); } });
                else {

                    const den1 = new Map(), dnes = yield* utoky(kroky[0], M, nejA), vojska = new Map();
                    for (const o of dnes) {
                        const z = minus(o.u, o.l), kz = z.join();
                        if (!den1.has(kz)) {
                            let moje = [];
                            if (sk.stret) yield* projdi(M, nejA, (a, b, c) => { if (soucet([a, b, c]) >= kroky[1].nej) moje.push({ u: [a, b, c] }); }, z);
                            else moje = yield* utoky(kroky[1], M, nejA, z);
                            den1.set(kz, moje);
                        }
                        den1.get(kz).forEach(q => {
                            const X = q.u;
                            if (X[0] + o.l[0] > nejA(X[1] + o.l[1], X[2] + o.l[2])) return;
                            const k = (X[0] * 512 + X[1]) * 512 + X[2], m = vojska.get(k) || vojska.set(k, { X: X, ls: [] }).get(k);
                            if (m.ls.some(p => mensi(p.l, o.l))) return;
                            m.ls = m.ls.filter(p => !mensi(o.l, p.l)); m.ls.push(o);
                        });
                        hlidej(); yield;
                    }
                    let i = 0;
                    for (const m of vojska.values()) { zitra(m.X, m.ls); if (++i % 50 === 0) { hlidej(); yield; } }
                }
                const sam = tabulka();
                yield* jedenS(x, mx, varianta, sam);
                sam.konec().forEach(o => dej(o.v, [0, 0, 0], { x: x, u: o.jak.u, v: o.v, w: [0, 0, 0], r: varianta.r }));
                nej.forEach(o => volby[x].push(o));
                hlidej(); yield;
              }
                if (!volby[x].length) return [];
                zapamatuj(x, volby[x].map(o => o.s));
                hlidej(); yield;
            }

            const meziSk = stropSk();
            const vejde = (v, zbyva) => meziSk.every(q => krat(q.c, v) + zbyva.reduce((s, x) => s + odhad(x, q.c, mx), 0) <= q.max + 1e-6);
            let spojene = [{ s: [0, 0, 0], w: [0, 0, 0], k: 0, c: [] }];
            for (let j = 0; j < sk.kam.length; j++) {
                const ostatni = sk.kam.filter((x, q) => q !== j), dal = sk.kam.slice(j + 1), nove = new Map();
                const moje = yield* orez(volby[sk.kam[j]].filter(o => vejde(o.s, ostatni)));
                for (let i = 0; i < spojene.length; i++) {
                    const p = spojene[i];
                    moje.forEach(o => {
                        const s = plus(p.s, o.s), w0 = plus(p.w, o.w), cena = p.k + o.k;
                        if (cena > strR || !mensi(s, mx) || (sk.stret && !mensi(w0, strop)) || !vejde(s, dal)) return;
                        const w = min2(w0, strop), k1 = (((s[1] * 512 + s[2]) * 512 + w[0]) * 512 + w[1]) * 512 + w[2];
                        const k = cena ? k1 + '|' + cena : k1, q = nove.get(k);
                        if (!q || s[0] < q.s[0]) nove.set(k, { s: s, w: w, k: cena, c: p.c.concat(o.c) });
                    });
                    if (i % 8 === 7) { hlidej(); yield; }
                }
                spojene = yield* orez(Array.from(nove.values()));
            }
            const T = tabulka();
            spojene.forEach(o => D.forEach(q => {
                if (o.k + q.k > strR || (sk.stret && !mensi(o.w, q.z))) return;
                const v = plus(plus(o.s, q.l), rjNezaporne(minus(q.z, o.w)));
                if (mensi(v, mx) && vejde(v, [])) T.dej(v, { retezy: o.c, D: q }, o.k + q.k);
            }));
            return T.konec();
        };

        const vyberRytiru = function* (cil, strop, cena, smi) {
            const j0 = { ks: 0, zl: 1, mana: 2 }[cil], poradi = [j0, 1, 0, 2].filter((j, i, a) => a.indexOf(j) === i);
            const mez = [Infinity, (strop || {}).zl || Infinity, (strop || {}).mana || Infinity], hlidat = [0, 1, 2].filter(j => j === j0 || mez[j] < Infinity);
            const driv = (a, b) => a.k - b.k || poradi.reduce((r, j) => r || a.m[j] - b.m[j], 0);
            let celkem = [{ k: 0, m: [0, 0, 0], rec: [], volba: {} }];
            for (let i = 0; i < klice.length; i++) {
                const doma = omez.doma[i], verb = (v) => [0, 1, 2].map(q => Math.max(0, v[q] - doma[q]));
                const jde = (v) => { const q = verb(v); return q[0] + q[1] + q[2] <= omez.limit[i] && q.every((m, j) => !m || smi[i][j]); };
                let zem = [{ v: [0, 0, 0], k: 0, volba: null }];
                for (const kl of klice[i]) {
                    const nove = new Map();
                    for (const p of zem) {
                        pamet[kl].forEach(o => {
                            const v = plus(p.v, o.v), k = p.k + o.k;
                            if (k > strR || !jde(v)) return;
                            const kk = (k * 512 + v[1]) * 512 + v[2], q = nove.get(kk);
                            if (!q || v[0] < q.v[0]) nove.set(kk, { v: v, k: k, volba: { kl: kl, o: o, pred: p.volba } });
                        });
                        hlidej(); yield;
                    }
                    const pole = Array.from(nove.values()).sort((p, q) => p.k - q.k || (p.v[0] + p.v[1] + p.v[2]) - (q.v[0] + q.v[1] + q.v[2]));
                    zem = [];
                    for (let a = 0; a < pole.length; a++) {
                        if (!zem.some(p => mensi(p.v, pole[a].v))) zem.push(pole[a]);
                        if (a % 200 === 199) { hlidej(); yield; }
                    }
                }
                const spojene = [], moje = zem.map(q => {
                    const rec = klice.map((x, j) => j === i ? verb(q.v) : [0, 0, 0]), c = cena(rec), r = rec[i];
                    return { k: q.k, m: [r[0] + r[1] + r[2], c.zl, c.mana], rec: r, volba: q.volba };
                });
                celkem.forEach(p => moje.forEach(q => {
                    const m = [0, 1, 2].map(j => p.m[j] + q.m[j]), k = p.k + q.k;
                    if (k > strR || m.some((x, j) => x > mez[j])) return;
                    const volba = Object.assign({}, p.volba);
                    for (let x = q.volba; x; x = x.pred) volba[x.kl] = x.o;
                    spojene.push({ k: k, m: m, rec: p.rec.concat([q.rec]), volba: volba });
                }));
                celkem = [];
                spojene.sort(driv).forEach(q => { if (!celkem.some(p => hlidat.every(j => p.m[j] <= q.m[j]))) celkem.push(q); });
                hlidej(); yield;
            }
            return celkem[0] || null;
        };

        const strR = omez.rytiri == null ? 0 : omez.rytiri;
        const pamet = {};
        return {
            klice: klice,
            vyberRytiru: vyberRytiru,

            priprav: function* () {
                for (let i = 0; i < klice.length; i++) for (const k of klice[i]) {
                    pamet[k] = skupina[k] ? yield* spolu(skupina[k], omez.mx[i]) : yield* jeden(k, omez.mx[i]);
                    if (!pamet[k].length) return false;
                    if (skupina[k]) skupina[k].z.concat(skupina[k].kam).forEach((x, j) => { if (j) skutecne[x] = new Map([KS].concat(omez.miry.map(m => m.c)).map(c => [c, 0])); });
                    zapamatuj(skupina[k] ? skupina[k].z[0] : k, pamet[k].map(o => o.v));
                    yield;
                }
                return true;
            },
            zpusoby: (k) => pamet[k].map(o => o.v),

            zapis: (volba) => {
                const nuly = () => [0, 0, 0];
                P.rozdel = {};
                const utoci = vsechny.concat(cile[1] || [], cile[2] || []), R = {};
                utoci.forEach(x => { S[x].r = true; });
                const rytir = (r) => Object.keys(r || {}).forEach(x => { S[x].r = r[x]; });
                vsechny.forEach(x => { S[x].pj = P.zdroje.map(nuly); });
                const dej = (x, v, u) => { S[x].u = u.slice(); S[x].p = minus(v, u); };
                Object.keys(volba).forEach(k => {

                    const o = volba[k].jak ? volba[k] : pamet[k].filter(q => q.v.join() === volba[k].join())[0];
                    if (!skupina[k]) { dej(k, o.v, o.jak.u); rytir(o.jak.r); return; }
                    const D = o.jak.D, w = o.jak.retezy.map(r => r.w.slice());
                    rytir(D.r);
                    o.jak.retezy.forEach(r => { dej(r.x, r.v, r.u); rytir(r.r); });

                    const volno = {}, z = skupina[k].z;
                    z.forEach(x => { dej(x, D.u[x], D.u[x]); volno[x] = D.po[x].slice(); P.rozdel[x] = {}; });
                    const chybi = rjNezaporne(minus(w.reduce(plus, [0, 0, 0]), z.reduce((s, x) => plus(s, volno[x]), [0, 0, 0])));
                    S[z[0]].p = chybi; volno[z[0]] = plus(volno[z[0]], chybi);
                    o.jak.retezy.forEach((r, i) => z.forEach(x => {
                        const n = min2(w[i], volno[x]);
                        volno[x] = minus(volno[x], n); w[i] = minus(w[i], n);
                        P.rozdel[x][retezy[r.x][1].x] = n;
                    }));
                });
                utoci.forEach(x => { R[x] = S[x].r; });
                return R;
            }
        };
    }

    function* rjPresneViceDnu(P, d, vz, co, dosud) {
        const st = rjSt(P), S = P.sloty;
        if (!rjUmiViceDnu(P, d, st)) return null;
        const kb = rjKolikVerbovat(rjBezRozpoctu(d), vz);
        if (kb.limit == null) return null;
        const strop = rjStropRozpoctu(d), ceny = d.ceny, miry = [], cenik = (q) => ceny.map(c => c[q]);
        if (strop && strop.zl < Infinity) miry.push({ c: cenik(0), max: strop.zl });
        if (strop && strop.mana < Infinity) miry.push({ c: cenik(1), max: strop.mana });
        const sRytirem = Object.keys(dosud.v.sloty).filter(x => dosud.v.sloty[x].pu && S[x].r);
        const rytiri = !P.omezRytire ? null : dosud.v.chyby.length ? Infinity : sRytirem.reduce((a, x) => a + rjCenaRytire(st.denKroku[x] || 0), 0);
        if (!dosud.v.chyby.length && !P.omezRytire) {
            const w = dosud.v.verb, v = w.verb;
            miry.push(co ? { c: cenik(co === 'zl' ? 0 : 1), max: co === 'zl' ? w.zlato + w.domyZlato : w.mana } : { c: [1, 1, 1], max: v[0] + v[1] + v[2] });
        }
        const zeme = P.zdroje.map((z, i) => ({ doma: ((d.zdroje[i] || {}).doma || [0, 0, 0]).map(cislo), limit: (kb.limity || [])[i] || 0, smi: kb.smi[i] }));
        const vice = rjViceDnu(P, d, { mx: zeme.map(z => [0, 1, 2].map(t => z.doma[t] + (z.smi[t] ? z.limit : 0))),
            doma: zeme.map(z => z.doma), limit: zeme.map(z => z.limit), miry: miry, rytiri: rytiri });
        try { if (!(yield* vice.priprav())) return null; } catch (e) { if (e === RJ_VICE_MS) return null; throw e; }
        const D = rjDnes(P, d, kb, vice);
        let sel;
        if (P.omezRytire) {
            try { sel = yield* vice.vyberRytiru(co || 'ks', strop, D.cena, zeme.map(z => z.smi)); } catch (e) { if (e === RJ_VICE_MS) return null; throw e; }
        } else sel = yield* D.vyber(co || 'ks', strop, null, null);
        if (!sel) return null;
        const R = vice.zapis(sel.volba || sel.utoky);

        const projde = () => !rjSpocti(P, d).chyby.length;
        if (!projde()) return null;
        D.zeme.forEach((z, i) => {
            const moje = st.den[0].filter(x => S[x] && S[x].zem && st.zdroj(x) === i);
            if (!moje.length) return;
            const kose = moje.filter(x => !rjStret(P, x)).map(x => S[x].p).concat(moje.map(x => S[x].u));

            const pouzito = moje.reduce((s, x) => rjSecti(s, rjSecti(S[x].u, S[x].p)), [0, 0, 0]);
            const zbyva = rjNezaporne(rjOdecti(rjSecti(z.doma, sel.rec[i]), pouzito));
            for (let t = 0; t < 3; t++) while (zbyva[t] > 0) {
                const kam = kose.filter(a => { a[t] += zbyva[t]; const ok = projde(); a[t] -= zbyva[t]; return ok; })[0];
                const n = kam ? zbyva[t] : 1, a = kam || kose.filter(q => { q[t]++; const ok = projde(); q[t]--; return ok; })[0];
                if (!a) break;
                a[t] += n; zbyva[t] -= n;
            }
        });
        const v = D.soucet(sel.rec), kx = rjKolikVerbovat(d, vz);
        const kv = Object.assign({}, kx, { v: v, rozdeleni: sel.rec, max: null });
        if (co) {
            const domy = kb.domyCena ? kb.domyCena(sel.rec) : 0;
            if (co === 'zl' && kb.domyCena) { kv.domyZl = kb.domyCena; kv.domyStrop = () => domy; }
            kv.uspora = co;
        } else if (v.some((n, t) => n < kx.v[t])) kv.max = kx.v;
        return { kv: kv, v: yield* rjHledej(P, d, kv, P.omezRytire ? R : null), R: P.omezRytire ? R : null };
    }

    function* rjHledej(P, d, kv, pevneR, rychle, budget) {
        const S = P.sloty, st = rjSt(P), nZ = P.zdroje.length;
        const den0 = st.den[0].filter(x => S[x].zem);

        const dalsi = [].concat(st.den[1], st.den[2]).filter(y => S[y].zem);
        if (!pevneR && !budget) dalsi.forEach(y => { S[y].r = true; });

        const H = d.hotove || {};
        const hotovyUtok = (x) => !!(H[x] && H[x].u);
        const rSloty = (pevneR ? [] : budget ? den0.concat(dalsi) : den0).filter(x => !hotovyUtok(x));
        const denSlotu = (x) => st.denKroku[x] || 0;

        const rec = (kv.rozdeleni || []).map(a => a.slice());
        while (rec.length < nZ) rec.push([0, 0, 0]);
        const limity = (kv.limity || []).map(l => l || 0);

        const naDoraz = kv.naDoraz || [];

        const smiVerb = kv.smi || rjSmiVerbZdroju(P.zdroje);

        const kosDef = [];
        den0.forEach(x => {
            if (!hotovyUtok(x)) kosDef.push([x, 'u', st.zdroj(x)]);

            if (!(H[x] && H[x].p) && !rjStret(P, x)) kosDef.push([x, 'p', st.zdroj(x)]);
            if (!rjStret(P, x)) rjJinam(P, st, x).forEach(i => { if (!(H[x] && H[x].pj[i]) && rjDojde(rjJinamJak(P, st, x, i, d.jde))) kosDef.push([x, 'pj', i]); });
        });
        const kosCti = ([x, t, i]) => t === 'pj' ? (S[x].pj || [])[i] : S[x][t];
        const puvodni = kosDef.map(k => (Array.isArray(kosCti(k)) ? kosCti(k) : [0, 0, 0]).map(cislo));
        const puvRozdel = JSON.parse(JSON.stringify(P.rozdel || {}));
        const puvR = {};
        den0.concat(dalsi).forEach(x => { puvR[x] = !!S[x].r; });
        den0.forEach(x => { S[x].pj = P.zdroje.map((z, i) => H[x] && H[x].pj[i] ? ((S[x].pj || [])[i] || [0, 0, 0]).map(cislo) : [0, 0, 0]); });
        const kose = kosDef.map(([x, t, i]) => { const a = [0, 0, 0]; if (t === 'pj') S[x].pj[i] = a; else S[x][t] = a; return a; });
        const kosZdroj = kosDef.map(k => k[2]);
        const koseZdroje = P.zdroje.map((z, i) => kose.map((k, j) => j).filter(j => kosZdroj[j] === i));
        const suma = (a) => a[0] + a[1] + a[2];
        P.zdroje.forEach((z, i) => {
            if (koseZdroje[i].length) return;
            for (let t = 0; t < 3; t++) {
                for (let j = 0; j < nZ && rec[i][t] > 0; j++) {
                    if (!koseZdroje[j].length || !smiVerb[j][t]) continue;
                    const k = Math.min(rec[i][t], limity[j] - suma(rec[j]));
                    if (k > 0) { rec[i][t] -= k; rec[j][t] += k; }
                }
            }
        });

        const domaZdroju = P.zdroje.map((z, i) => ((d.zdroje[i] || {}).doma || [0, 0, 0]).map(cislo));
        let teply = den0.length > 0;
        if (teply) {
            const pouzite = P.zdroje.map(() => [0, 0, 0]);
            puvodni.forEach((a, j) => { pouzite[kosZdroj[j]] = rjSecti(pouzite[kosZdroj[j]], a); });
            const recP = pouzite.map((a, i) => rjOdecti(a, domaZdroju[i]));
            const soucet = (pole) => pole.reduce(rjSecti, [0, 0, 0]);
            teply = recP.every((a, i) => a.every((n, t) => n >= 0 && (n === 0 || smiVerb[i][t]))
                    && suma(a) <= Math.max(limity[i], suma(rec[i])))
                && soucet(recP).every((n, t) => n === soucet(rec)[t])

                && (!kv.domyZl || !kv.domyStrop || kv.domyZl(recP) <= Math.max(kv.domyZl(rec), kv.domyStrop(soucet(rec))));
            if (teply) recP.forEach((a, i) => { rec[i] = a; });
        }
        const zasoby = P.zdroje.map((z, i) => rjSecti(domaZdroju[i], rec[i]));
        const celkem = zasoby.reduce(rjSecti, [0, 0, 0]);

        const domyNaRec = () => kv.domyZl ? kv.domyZl(rec) : 0;
        const domyStrop = kv.domyStrop ? kv.domyStrop(rec.reduce(rjSecti, [0, 0, 0])) : Infinity;

        const maxT1 = celkem[0] + 30;
        const vaha = [1, maxT1 + 1, (maxT1 + 1) * (celkem[1] + 1)];
        const maxZtrat = maxT1 * vaha[0] + celkem[1] * vaha[1] + celkem[2] * vaha[2];

        const CENA_R = maxZtrat + 1;
        const nDalsich = rSloty.filter(x => denSlotu(x) > 0).length;
        const CENA_R_DNES = CENA_R * (1.002 * nDalsich + 1);
        const cenaR = (x) => !budget ? 0.001 : denSlotu(x) === 0 ? CENA_R_DNES : CENA_R * (denSlotu(x) === 1 ? 1.002 : 1.001);
        const CENA_CHYBI = budget ? rSloty.reduce((c, x) => c + cenaR(x), 0) + CENA_R : 2 * maxZtrat + 2;

        const dh = Object.assign({}, d, {
            rozpocet: null,

            zombie: null, zombieMax: null
        });
        den0.forEach(x => { if (!hotovyUtok(x)) S[x].r = false; });
        if (pevneR) den0.concat(dalsi).forEach(x => { if (!hotovyUtok(x)) S[x].r = !!pevneR[x]; });
        P.rozdel = {};
        const cile = rjCileStruktury(P, st);

        const pres = [];
        for (let dd = 0; dd + 1 < st.dny; dd++) {
            st.den[dd].forEach(x => {
                if (S[x].zem && S[x].dal === 'presun' && (cile[dd + 1] || []).length && (dd === 0 || (cile[dd] || []).includes(x))) {

                    const kam = cile[dd + 1].filter(y => rjDojde(rjJdeZKroku(P, x, y, d.jde)) && !rjStret(P, y));
                    if (kam.length) pres.push([x, kam]);
                }
            });
        }
        const casti = [];
        pres.forEach(([x, cl]) => {
            P.rozdel[x] = {};
            cl.forEach((y, k) => {
                P.rozdel[x][y] = k === cl.length - 1 ? '*' : [0, 0, 0];
                if (k < cl.length - 1) casti.push([x, y]);
            });
        });

        const magnety = (() => {
            const m = rjSlotyMax(P);
            if (m.length) return m;
            const h = den0.filter(x => S[x].h)[0];
            if (!h) return [];
            const vet = (P.vetve || []).filter(b => (b.kroky || []).indexOf(h) > -1)[0];
            const kroky = (vet ? vet.kroky : [h]).filter(x => S[x] && S[x].zem);
            return kroky.length ? [kroky[kroky.length - 1]] : [];
        })();
        const lexMax = (celkem[2] + 1) * (celkem[1] + 1) * (celkem[0] + 1);

        const CENA_HRDINA = maxZtrat;

        let prosloVse = false;

        const hlidane = rjHlidaObranu(P, st, H), VAHA_CILE = hlidane.reduce((a, x) => a + rjCil(S[x]), 0);
        const VAHA_UTOKU = 1000 + VAHA_CILE * (hlidane.length + 1);
        const hodnoceni = rjRychleHodnoceni(P, dh, st, vaha);

        const jineStale = rjSpocti(P, dh).chyby.filter(c => !/nestačí o \d+/.test(c.text) && c.slot !== 'verb').length - hodnoceni().jine;
        const hodnota = () => {
            const v = hodnoceni();
            prosloVse = v.chybi === 0 && v.chybiObr === 0;

            let vyr = 0;
            if (nZ > 1) for (let i = 0; i < nZ; i++) { const n = suma(domaZdroju[i]) + suma(rec[i]); vyr += n * n; }

            let hrd = 0;
            if (magnety.length) {
                let nej = Infinity, soucet = 0;
                for (let i = 0; i < magnety.length; i++) {
                    const k = v.kroky[magnety[i]];

                    const p = k && k.obrOk ? 1 : k ? (((k.c * (celkem[1] + 1)) + k.b) * (celkem[0] + 1) + k.a) / lexMax : 0;
                    if (p < nej) nej = p;
                    soucet += p;
                }
                hrd = CENA_HRDINA * (1 - (0.9 * nej + 0.1 * soucet / magnety.length));
            }
            let ryt = 0;
            for (let i = 0; i < rSloty.length; i++) if (S[rSloty[i]].r) ryt += cenaR(rSloty[i]);
            return (v.jine + jineStale) * CENA_CHYBI * 1e6 + v.nestaci * CENA_CHYBI * VAHA_UTOKU + (v.chybi + v.chybiObr + v.bezObr * VAHA_CILE) * CENA_CHYBI + v.ztraty
                + ryt + hrd + vyr * 1e-7;
        };
        const stav = () => ({ k: kose.map(a => a.slice()), c: casti.map(([x, y]) => P.rozdel[x][y].slice()),
                              r: rSloty.map(x => S[x].r), rec: rec.map(a => a.slice()) });
        const nastav = (s) => {
            kose.forEach((a, i) => { for (let t = 0; t < 3; t++) a[t] = s.k[i][t]; });
            casti.forEach(([x, y], i) => { const a = P.rozdel[x][y]; for (let t = 0; t < 3; t++) a[t] = s.c[i][t]; });
            rSloty.forEach((x, i) => { S[x].r = s.r[i]; });
            rec.forEach((a, i) => { for (let t = 0; t < 3; t++) a[t] = s.rec[i][t]; });
        };
        const nahodny = (rnd, a) => a[Math.floor(rnd() * a.length)];

        const prelij = (t, a, b) => {
            const i = kosZdroj[a], j = kosZdroj[b];
            if (i === j || !kose[a][t] || !(rec[i][t] > 0) || suma(rec[j]) >= limity[j] || !smiVerb[j][t]) return null;

            if (naDoraz[i] && suma(rec[i]) <= limity[i]) return null;
            const pred = domyNaRec();
            rec[i][t]--; rec[j][t]++;
            const po = domyNaRec();
            if (po > pred && po > domyStrop) { rec[i][t]++; rec[j][t]--; return null; }
            kose[a][t]--; kose[b][t]++;
            return () => { kose[a][t]++; kose[b][t]--; rec[i][t]++; rec[j][t]--; };
        };

        const tah = (rnd) => {
            const r = rnd();
            if (nZ > 1 && r < 0.1) {
                return prelij(Math.floor(rnd() * 3), Math.floor(rnd() * kose.length), Math.floor(rnd() * kose.length));
            }
            if (r < 0.8 || (!casti.length && r < 0.95)) {
                const t = Math.floor(rnd() * 3), a = Math.floor(rnd() * kose.length);
                if (!kose[a][t]) return null;
                const b = nahodny(rnd, koseZdroje[kosZdroj[a]]);
                if (a === b) return null;
                const n = rnd() < 0.7 ? 1 : 1 + Math.floor(rnd() * Math.min(3, kose[a][t]));
                kose[a][t] -= n; kose[b][t] += n;
                return () => { kose[a][t] += n; kose[b][t] -= n; };
            }
            if (r < 0.95 && casti.length) {
                const [x, y] = nahodny(rnd, casti);
                const t = Math.floor(rnd() * 3), z = rnd() < 0.5 ? -1 : 1, c = P.rozdel[x][y];
                if (c[t] + z < 0) return null;
                c[t] += z;
                return () => { c[t] -= z; };
            }
            if (!rSloty.length) return null;
            const x = nahodny(rnd, rSloty);
            S[x].r = !S[x].r;
            return () => { S[x].r = !S[x].r; };
        };

        const BEHU = kv.plan ? 48 : 12, KROKU = 6000;
        let nej = null, nejH = Infinity, hotovo = false;
        const jedenBeh = (beh) => {
            const rnd = rjNahoda(20261018 + beh);
            kose.forEach(a => { a[0] = a[1] = a[2] = 0; });
            casti.forEach(([x, y]) => { P.rozdel[x][y].fill(0); });
            rSloty.forEach(x => { S[x].r = beh % 2 === 1; });

            const start = kv.plan || teply ? [kv.plan ? 'dany' : 'teply', 'umerne'][beh] || 'nahodne' : (beh === 0 ? 'umerne' : 'nahodne');
            if (start === 'dany') {
                P.zdroje.forEach((z, i) => {

                    const zbyva = zasoby[i].slice(), moje = koseZdroje[i];
                    moje.forEach(j => {
                        const u = kosDef[j][1] === 'u' && kv.plan.utoky[kosDef[j][0]];
                        if (u) for (let t = 0; t < 3; t++) { kose[j][t] = Math.min(u[t], zbyva[t]); zbyva[t] -= kose[j][t]; }
                    });
                    const kam = moje.filter(j => kosDef[j][1] === 'u' && kv.plan.nevysle[kosDef[j][0]])[0];
                    const cil = kose[kam != null ? kam : moje[0]];
                    if (cil) for (let t = 0; t < 3; t++) cil[t] += zbyva[t];
                });
                rSloty.forEach(x => { S[x].r = true; });
            }
            if (start === 'teply') {
                puvodni.forEach((a, j) => { for (let t = 0; t < 3; t++) kose[j][t] = a[t]; });
                casti.forEach(([x, y]) => { const c = (puvRozdel[x] || {})[y]; if (Array.isArray(c)) for (let t = 0; t < 3; t++) P.rozdel[x][y][t] = cislo(c[t]); });
                rSloty.forEach(x => { S[x].r = puvR[x]; });
            }
            if (start === 'umerne' || start === 'nahodne') P.zdroje.forEach((z, i) => {
                const moje = koseZdroje[i];
                if (!moje.length) return;
                const utoky = moje.filter(j => kosDef[j][1] === 'u');
                const vahy = utoky.map(j => { const pu = dh.puNa(kosDef[j][0], 0); return pu ? pu.pu : 1; });
                for (let t = 0; t < 3; t++) {
                    if (start === 'umerne' && utoky.length) rjRozdelUmerne(zasoby[i][t], vahy).forEach((n, k) => { kose[utoky[k]][t] += n; });
                    else for (let n = 0; n < zasoby[i][t]; n++) kose[nahodny(rnd, moje)][t]++;
                }
            });
            let h = hodnota();
            if (h < nejH) { nejH = h; nej = stav(); }
            if (rychle && prosloVse) { hotovo = true; return; }
            for (let krok = 0; krok < KROKU; krok++) {
                const T = 20 * (1 - krok / KROKU) + 0.05;
                const zpet = tah(rnd);
                if (!zpet) continue;
                const h2 = hodnota();
                if (h2 <= h || rnd() < Math.exp((h - h2) / T)) {
                    h = h2;
                    if (h < nejH) { nejH = h; nej = stav(); }

                    if (rychle && prosloVse) { hotovo = true; break; }
                } else zpet();
            }

            for (let i = 0; i < nZ; i++) for (let t = 0; t < 3; t++) rec[i][t] = (nej ? nej.rec[i][t] : rec[i][t]);
            nastav(nej);

            P.zdroje.forEach((z, i) => { zasoby[i] = rjSecti(domaZdroju[i], rec[i]); });
        };
        for (let beh = 0; beh < BEHU && !hotovo; beh++) { jedenBeh(beh); yield; }

        nastav(nej);
        for (let kolo = 0; kolo < (rychle ? 0 : 200); kolo++) {
            let lepsi = false;
            const zkus = (proved, zpet) => {
                proved();
                const h2 = hodnota();
                if (h2 < nejH - 1e-9) { nejH = h2; lepsi = true; return true; }
                zpet(); return false;
            };
            for (let t = 0; t < 3 && !lepsi; t++) {
                for (let a = 0; a < kose.length && !lepsi; a++) {
                    for (let b = 0; b < kose.length && !lepsi; b++) {
                        if (a === b || !kose[a][t]) continue;
                        if (kosZdroj[a] === kosZdroj[b]) {
                            zkus(() => { kose[a][t]--; kose[b][t]++; }, () => { kose[a][t]++; kose[b][t]--; });
                        } else {
                            const zpet = prelij(t, a, b);
                            if (!zpet) continue;
                            const h2 = hodnota();
                            if (h2 < nejH - 1e-9) { nejH = h2; lepsi = true; } else zpet();
                        }
                    }
                }
            }
            for (let i = 0; i < casti.length && !lepsi; i++) {
                const c = P.rozdel[casti[i][0]][casti[i][1]];
                for (let t = 0; t < 3 && !lepsi; t++) {
                    for (const z of [1, -1]) {
                        if (lepsi || c[t] + z < 0) continue;
                        zkus(() => { c[t] += z; }, () => { c[t] -= z; });
                    }
                }
            }
            for (let i = 0; i < rSloty.length && !lepsi; i++) {
                const x = rSloty[i];
                zkus(() => { S[x].r = !S[x].r; }, () => { S[x].r = !S[x].r; });
            }
            if (!lepsi) break;
            yield;
        }

        for (let i = 0; i < nZ; i++) for (let j = i + 1; j < nZ; j++) for (let t = 0; t < 3; t++) {
            const volny = (x, z) => !(H[x] && (H[x].p || H[x].pj[z]));
            const ij = den0.filter(x => st.zdroj(x) === j && S[x].pj[i] && S[x].pj[i][t] > 0 && volny(x, i));
            const ji = den0.filter(x => st.zdroj(x) === i && S[x].pj[j] && S[x].pj[j][t] > 0 && volny(x, j));
            while (ij.length && ji.length) {
                const x = ij[0], y = ji[0];
                const k = Math.min(S[x].pj[i][t], S[y].pj[j][t]);
                S[x].pj[i][t] -= k; S[x].p[t] += k;
                S[y].pj[j][t] -= k; S[y].p[t] += k;
                if (!S[x].pj[i][t]) ij.shift();
                if (!S[y].pj[j][t]) ji.shift();
            }
        }

        if (!rychle) {
            let h0 = hodnota();
            den0.forEach(x => {
                if (hotovyUtok(x) || (H[x] && H[x].p) || !Array.isArray(S[x].p) || !Array.isArray(S[x].u)) return;
                for (let t = 0; t < 3; t++) {
                    while (S[x].p[t] > 0) {
                        S[x].p[t]--; S[x].u[t]++;
                        const h2 = hodnota();
                        if (h2 <= h0 + 1e-9) { h0 = Math.min(h0, h2); continue; }
                        S[x].p[t]++; S[x].u[t]--;
                        break;
                    }
                }
            });
        }

        const v = rjSpocti(P, dh);
        pres.forEach(([x, cl]) => {
            let poslano = [0, 0, 0];
            cl.forEach(y => { if (P.rozdel[x][y] !== '*') poslano = rjSecti(poslano, P.rozdel[x][y]); });
            cl.forEach(y => {
                if (P.rozdel[x][y] === '*') P.rozdel[x][y] = v.sloty[x] ? rjNezaporne(rjOdecti(v.sloty[x].zitra, poslano)) : [0, 0, 0];
            });
        });
        return rjSpocti(P, d);
    }

    function* rjBudget(P, d, kv) {

        const st = rjSt(P);
        const nestaci = (v) => v.chyby.some(c => /nestačí/.test(c.text));
        const kopie = () => JSON.parse(JSON.stringify({ sloty: P.sloty, rozdel: P.rozdel }));
        const vrat = (k) => { P.sloty = JSON.parse(JSON.stringify(k.sloty)); P.rozdel = JSON.parse(JSON.stringify(k.rozdel)); };
        const ZEME = [].concat(st.den[0], st.den[1], st.den[2]);
        const R = {};
        ZEME.forEach(x => { if (P.sloty[x].zem) R[x] = true; });
        let v = yield* rjHledej(P, d, kv, R);
        if (nestaci(v)) return v;
        const utoky = ZEME.filter(x => v.sloty[x] && v.sloty[x].pu);

        const klic = (sl) => {
            const r = utoky.filter(x => sl[x].r);
            const poDnech = [0, 1, 2].map(dd => r.filter(x => (st.denKroku[x] || 0) === dd).length);
            return [poDnech[0], r.length, poDnech[1], poDnech[2]];
        };
        const lepsi = (a, b) => { for (let i = 0; i < 4; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };

        const rusit = function* (R) {
            let dobry = kopie();
            for (const x of utoky) {
                if (!R[x]) continue;
                R[x] = false;
                if (!nestaci(yield* rjHledej(P, d, kv, R, true))) dobry = kopie();
                else R[x] = true;
            }
            const vv = yield* rjHledej(P, d, kv, R);
            return nestaci(vv) ? dobry : kopie();
        };

        let kandidat = yield* rusit(R);

        const v1 = yield* rjHledej(P, d, kv, null, false, true);
        if (!nestaci(v1)) {
            const R1 = {};
            utoky.forEach(x => { R1[x] = !!P.sloty[x].r; });
            const k1 = yield* rusit(R1);
            if (lepsi(klic(k1.sloty), klic(kandidat.sloty))) kandidat = k1;
        }

        vrat(kandidat);
        return rjSpocti(P, d);
    }

    const rjKvS = (kv, v) => Object.assign({}, kv, { v: v.slice(),
        rozdeleni: kv.rozloz ? kv.rozloz(v) : rjRozdelVerb(v, kv.limity, kv.smi, kv.naDoraz) });

    function rjUrciteMalo(P, d, kv, pevneR) {
        const ut = rjUtoky(), st = rjSt(P), H = d.hotove || {}, nZ = P.zdroje.length;
        const doma = P.zdroje.map((z, i) => ((d.zdroje[i] || {}).doma || [0, 0, 0]).map(cislo));
        const nsd = (a, b) => b ? nsd(b, a % b) : a;
        const smi = kv.smi || rjSmiVerbZdroju(P.zdroje);
        const potreba = P.zdroje.map(() => 0);
        st.den[0].forEach(x => {
            const s = P.sloty[x], i = st.zdroj(x);
            if (!s || !s.zem || (H[x] && H[x].u)) return;
            const p = d.puNa(x, 0);
            if (!p || !(p.pu > 0)) return;

            let nejmin = 0;
            [0, 1, 2].forEach(t => {
                if (!(ut[t] > 0)) return;
                const n = rjKolikJesteTreba(t, [0, 0, 0], p.pu, (u) =>
                    d.sila(u, !!s.h, pevneR ? !!pevneR[x] : true, !!s.w, (d.zdroje[i] || {}).st));
                if (n) nejmin = Math.max(nejmin, (n - 1) * ut[t] + 1);
            });

            const g = [0, 1, 2].filter(t => ut[t] > 0 && (doma[i][t] > 0 || smi[i][t])).reduce((a, t) => nsd(a, ut[t]), 0) || 1;
            potreba[i] += Math.ceil(nejmin / g) * g;
        });
        const chybi = potreba.map((n, i) => Math.max(0, n - doma[i][0] * ut[0] - doma[i][1] * ut[1] - doma[i][2] * ut[2]));
        const celkem = chybi.reduce((a, b) => a + b, 0);
        return (v) => {
            if (v[0] * ut[0] + v[1] * ut[1] + v[2] * ut[2] < celkem) return true;

            const mam = [0, 1, 2].filter(t => v[t] > 0).sort((a, b) => ut[a] - ut[b]);
            if (!mam.length) return celkem > 0;
            const slaby = ut[mam[0]], silny = ut[mam[mam.length - 1]];
            let silnych = 0;
            for (let i = 0; i < nZ; i++) {
                const zbyva = chybi[i] - slaby * ((kv.limity || [])[i] || 0);
                if (zbyva <= 0) continue;
                if (silny === slaby) return true;
                silnych += Math.ceil(zbyva / (silny - slaby));
            }
            return silnych > mam.filter(t => ut[t] > slaby).reduce((a, t) => a + v[t], 0);
        };
    }

    function rjZkousecka(P, d, kv, pevneR) {
        const hotove = {}, dobre = [], spatne = [];
        let posledni = null;
        const aspon = (a, b) => a.every((n, t) => n >= b[t]);
        const vysledek = function* (v) {
            const k = v.join('.');
            if (hotove[k]) return hotove[k].r;
            const r = [0, 0];
            (yield* rjHledej(P, d, rjKvS(kv, v), pevneR || null, true)).chyby.forEach(c => {
                if (!/nestačí/.test(c.text)) return;
                const m = /nestačí o (\d+)/.exec(c.text);
                r[0] += /^obrana/.test(c.text) ? 0.001 : 1;
                r[1] += m ? +m[1] : 0;
            });
            hotove[k] = { r: r, plan: null };
            if (r[0]) spatne.push(v.slice());
            else { dobre.push(v.slice()); posledni = hotove[k].plan = JSON.stringify({ sloty: P.sloty, rozdel: P.rozdel }); }
            return r;
        };
        const malo = rjUrciteMalo(P, d, kv, pevneR);
        const presne = function* (v) { return !!(hotove[v.join('.')] || !malo(v)) && !(yield* vysledek(v))[0]; };
        const projde = function* (v) { return dobre.some(g => aspon(v, g)) || (!spatne.some(b => aspon(b, v)) && (yield* presne(v))); };
        const nastavPlan = function* (v) {
            const plan = (yield* presne(v)) ? hotove[v.join('.')].plan : posledni;
            if (plan) { const o = JSON.parse(plan); P.sloty = o.sloty; P.rozdel = o.rozdel; }
        };
        return { projde: projde, presne: presne, vysledek: vysledek, nastavPlan: nastavPlan };
    }

    const rjPlatiRasa = (co) => (RJ_CENY[rjRasa()] || RJ_CENY.men).some(c => c[co === 'zl' ? 0 : 1] > 0);
    const rjUspora = (P) => P.maxVerb ? null : P.budgetZl && rjPlatiRasa('zl') ? 'zl'
        : P.budgetMana && rjPlatiRasa('mana') ? 'mana' : null;

    function* rjKrajniVerby(P, d, vz, pevneR, co) {
        const kb = rjKolikVerbovat(Object.assign({}, d, { rozpocet: null }), vz), ut = rjUtoky();
        if (!kb.limit || !kb.v.some(n => n > 0)) return { kb: kb, verby: [] };
        const Z = rjZkousecka(P, d, kb, pevneR);
        if (!(yield* Z.projde(kb.v))) return { kb: kb, verby: [] };
        const strop = (v, t) => Math.max(v[t], Math.min(kb.limitT[t], kb.limit - v[0] - v[1] - v[2] + v[t]));
        const verby = [];
        for (const c of co) {
            const q = c === 'zl' ? 0 : 1, zaUtok = (t) => ut[t] > 0 ? d.ceny[t][q] / ut[t] : Infinity;
            const poradi = [0, 1, 2].filter(t => vz[t]).sort((a, b) => (zaUtok(b) - zaUtok(a)) || (ut[a] - ut[b]));
            let v = kb.v.slice();
            for (let i = 0; i < poradi.length; i++) {
                const t = poradi[i], vPred = v;
                const s = (n) => {
                    const o = vPred.slice(); o[t] = n;
                    poradi.slice(i + 1).reverse().forEach(x => { o[x] = strop(o, x); });
                    return o;
                };
                let lo = Math.min(kb.podlaha[t], v[t]), hi = v[t];
                while (lo < hi) { const m = (lo + hi) >> 1; if (yield* Z.projde(s(m))) hi = m; else lo = m + 1; }
                v = s(lo);
            }
            verby.push(v);
        }
        verby.push((yield* rjNejmensiVerb(P, d, kb, pevneR, Z)).v);
        return { kb: kb, verby: verby.filter((v, i, a) => a.findIndex(w => w.join() === v.join()) === i) };
    }

    function* rjVerbDoRozpoctu(P, d, vz, kv, pevneR, jenZkus) {
        const roz = d.rozpocet || {}, co = ['zl', 'mana'].filter(c => roz[c] > 0);
        if (!co.length || !kv.limit) return kv;
        const Z0 = rjZkousecka(P, d, kv, pevneR);
        if (yield* Z0.presne(kv.v)) return kv;
        let nej = kv, nejR = yield* Z0.vysledek(kv.v), chybi = null;
        const varianty = [d].concat((d.naDoraz || []).some(Boolean) ? [Object.assign({}, d, { naDoraz: [] })] : []);
        for (let i = 0; i < varianty.length; i++) {
            const dx = varianty[i], kx = i ? rjKolikVerbovat(dx, vz) : kv, Z = i ? rjZkousecka(P, d, kx, pevneR) : Z0;
            const { kb, verby } = yield* rjKrajniVerby(P, dx, vz, pevneR, co);

            const t0 = [0, 1, 2].filter(t => vz[t])[0];
            const dosyp = (v) => {
                const o = v.slice(), zk = (n) => { const w = v.slice(); w[t0] = n; return w; };
                let lo = v[t0], hi = kx.limit;
                while (lo < hi) { const m = (lo + hi + 1) >> 1; if (kx.vejde(zk(m))) lo = m; else hi = m - 1; }
                o[t0] = lo;
                return o;
            };
            for (const v of verby.filter(kx.vejde)) {
                const plny = dosyp(v);
                if (yield* Z.presne(plny)) return rjKvS(kx, plny);
                if (yield* Z.presne(v)) return rjKvS(kx, v);
            }

            if (!jenZkus) {
                const zkusene = {};
                for (const v of verby.length ? verby : [kb.v]) for (const k of [1, 0.9, 0.8, 0.65, 0.5]) {
                    const o = v.map((n, t) => t === t0 ? 0 : Math.round(n * k));
                    if (!kx.vejde(o)) continue;
                    const w = dosyp(o), klic = w.join('.');
                    if (zkusene[klic]) continue;
                    zkusene[klic] = true;
                    const r = yield* Z.vysledek(w);
                    if (rjLexMensi(r, nejR)) { nejR = r; nej = rjKvS(kx, w); }
                }
                if (!nejR[0]) return nej;
            }

            verby.forEach(v => {
                const c = kb.cena(v), pres = co.map(x => Math.max(0, c[x] - roz[x]));
                const mira = Math.max.apply(null, pres.map((n, j) => n / roz[co[j]]));
                if (mira > 0 && (!chybi || mira < chybi.mira)) chybi = { mira: mira, v: v, cena: c, pres: co.map((x, j) => [x, pres[j]]).filter(x => x[1] > 0) };
            });
        }
        return Object.assign({}, nej, { nevyslo: true, chybiZdroje: chybi });
    }

    function* rjNejlevnejsiVerb(P, d, vz, kv, pevneR, co) {
        if (!kv.limit) return null;
        const { kb, verby } = yield* rjKrajniVerby(P, d, vz, pevneR, [co]);
        const jine = co === 'zl' ? 'mana' : 'zl';
        const cena = (v) => { const c = kb.cena(v); return [c[co], c[jine], v[0] + v[1] + v[2]]; };
        const Z = rjZkousecka(P, d, kv, pevneR);
        for (const v of verby.filter(kv.vejde).sort((a, b) => rjLexMensi(cena(a), cena(b)) ? -1 : 1)) {
            if (co === 'zl') {
                const uzky = rjKvS(kv, v), domy = kb.domyCena(uzky.rozdeleni);
                uzky.domyZl = kb.domyCena; uzky.domyStrop = () => domy;
                const Zu = rjZkousecka(P, d, uzky, pevneR);
                if (yield* Zu.presne(v)) { yield* Zu.nastavPlan(v); return Object.assign(uzky, { uspora: co, max: null }); }
            }
            if (yield* Z.presne(v)) { yield* Z.nastavPlan(v); return Object.assign(rjKvS(kv, v), { uspora: co, max: null }); }
        }
        return null;
    }

    function* rjNejmensiVerb(P, d, kv, pevneR, zkousecka) {
        const ut = rjUtoky();
        const podlaha = kv.podlaha || [0, 0, 0];
        const Z = zkousecka || rjZkousecka(P, d, kv, pevneR), projde = Z.projde;
        const v0 = kv.v.slice();
        if (!v0.some(n => n > 0) || !(yield* projde(v0))) return kv;

        const sestup = function* (poradi) {
            const v = v0.slice();
            for (let kolo = 0; kolo < 2; kolo++) {
                for (const t of poradi) {
                    let lo = podlaha[t], hi = v[t];
                    if (hi < lo) { v[t] = hi; continue; }
                    while (lo < hi) {
                        const m = (lo + hi) >> 1, zk = v.slice();
                        zk[t] = m;
                        if (yield* projde(zk)) hi = m; else lo = m + 1;
                    }
                    v[t] = lo;
                }
            }
            return v;
        };

        const ceny = d.ceny || [[0, 0], [0, 0], [0, 0]];
        const skore = (v) => (v[0] + v[1] + v[2]) * 1e9
            + v[0] * ceny[0][0] + v[1] * ceny[1][0] + v[2] * ceny[2][0];
        const stupne = [0, 1, 2].filter(t => v0[t] > 0).sort((a, b) => ut[b] - ut[a]);
        let v = yield* sestup(stupne);
        if (stupne.length > 1) {
            const vb = yield* sestup(stupne.slice().reverse());
            if (skore(vb) < skore(v)) v = vb;
        }

        yield* Z.nastavPlan(v);
        return Object.assign(rjKvS(kv, v), { max: v.some((n, t) => n < kv.v[t]) ? kv.v : null });
    }

    function* rjNejmeneKol(P, vz) {
        const puvodni = P.kol;
        const strop = rjKola(), jenDnes = rjJenDnes(P, rjSt(P));
        const zaloha = JSON.parse(JSON.stringify({ sloty: P.sloty, rozdel: P.rozdel, kol: P.kol }));
        const vrat = () => { P.sloty = JSON.parse(JSON.stringify(zaloha.sloty)); P.rozdel = JSON.parse(JSON.stringify(zaloha.rozdel)); };
        const projde = function* (n) {
            P.kol = String(n);
            const d = rjVstupy();
            if (!jenDnes && Object.keys(rjTrojky(P, rjSt(P), d.hotove)).length) {
                const ok = !(yield* rjNavrhniTrojky(P, vz, true)).v.chyby.some(c => c.slot !== 'verb');
                vrat();
                return ok;
            }
            if (jenDnes) return !!(yield* rjDnes(P, d, rjKolikVerbovat(rjBezRozpoctu(d), vz)).vyber('ks', rjStropRozpoctu(d), null, null));
            const kv = rjKolikVerbovat(d, vz);

            const kr = yield* rjVerbDoRozpoctu(P, d, vz, kv, null, true);
            const ok = kr === kv ? yield* rjZkousecka(P, d, kv).presne(kv.v) : !kr.nevyslo;
            vrat();
            return ok;
        };
        let out = null;
        if (yield* projde(strop)) {
            let lo = 0, hi = strop;
            while (lo < hi) { const m = (lo + hi) >> 1; if (yield* projde(m)) hi = m; else lo = m + 1; }
            out = lo;
        }
        P.kol = puvodni;
        vrat();
        return out;
    }

    function* rjNavrhni() {
        const P = rjPlan, st = rjSt(P);

        const vz = [0, 1, 2].map(t => (P.zdroje || []).some(z => rjSmiVerb(z, t)));
        if (!st.den[0].some(x => P.sloty[x].zem)) { P.navrhInfo = 'Navrhni: nevyšlo — vyber aspoň jeden cíl na dnes'; return; }

        const kandidati = rjKandidatiHrdiny(P, st);
        let r, dosazen = null;
        if (kandidati.length) {
            const snimek = () => JSON.stringify({ sloty: P.sloty, rozdel: P.rozdel, kolNavrh: P.kolNavrh });
            const obnov = (s) => { const o = JSON.parse(s); P.sloty = o.sloty; P.rozdel = o.rozdel; P.kolNavrh = o.kolNavrh; };
            const start = snimek();
            let nej = null;
            for (const x of kandidati) {
                if (kandidati.length > 1) yield 'hrdina u ' + x + ' (' + (kandidati.indexOf(x) + 1) + ' z ' + kandidati.length + ')';
                obnov(start);
                st.den[0].forEach(y => { if (P.sloty[y]) P.sloty[y].h = y === x; });
                const r1 = yield* rjNavrhniBeh(P, vz);
                const sk = rjSkoreNavrhu(P, st, r1);
                if (!nej || rjLexMensi(sk, nej.sk)) nej = { sk: sk, x: x, r: r1, stav: snimek() };
            }
            obnov(nej.stav);
            r = nej.r;
            dosazen = nej.x;
        } else r = yield* rjNavrhniBeh(P, vz);
        const v = r.v, kv = r.kv;
        const padli = Object.keys(v.sloty).reduce((s, k) => rjSecti(s, v.sloty[k].padli), [0, 0, 0]);

        const verbPoZemich = v.verb.zdroje.length > 1 && v.verb.celkem
            ? ' (' + v.verb.zdroje.map((z, i) => rjJmenoZdroje(i) + ' ' + rjTri(z.verb)).join(', ') + ')' : '';
        const verbTxt = kv.limit == null ? 'limit verbu neznámý, jen vojsko doma'
            : 'verb ' + rjTri(kv.v) + verbPoZemich + (kv.uspora ? ' — nejlevněji, ' + (kv.uspora === 'zl' ? (v.verb.zlato + v.verb.domyZlato) + ' zl' : v.verb.mana + ' many')
                : kv.max ? ' — šetřím, max by bylo ' + rjTri(kv.max) : '');
        const kolTxt = r.kolZ != null ? ' · kol ' + rjKola() + ' místo ' + r.kolZ : '';
        const nestaci = v.chyby.filter(c => /nestačí|^trojek/.test(c.text));

        const utoky = Object.keys(v.sloty).filter(x => v.sloty[x].pu);
        const sRytirem = P.omezRytire ? utoky.filter(x => P.sloty[x].r).sort() : [];

        const rytiruDnes = sRytirem.filter(x => !(st.denKroku[x] || 0)).length;
        const rytirTxt = !P.omezRytire ? ''
            : !sRytirem.length ? ' · bez rytíře'
            : sRytirem.length === utoky.length ? ' · ⚠ rytíř potřeba u všech útoků'
            : ` · rytíř ${sRytirem.length} z ${utoky.length} (${sRytirem.join(', ')}), dnes ${rytiruDnes || 'žádný'}`;
        const hrdinaTxt = dosazen ? ' · hrdina → ' + dosazen : '';

        let chybiTxt = '';
        if (v.chyby.length && nestaci.length) {
            const kde = nestaci.map(c => c.slot + (/^obrana/.test(c.text) ? ' obrana' : /^trojek/.test(c.text) ? ' trojky' : '')).filter((x, i, a) => a.indexOf(x) === i).join(', ');

            const cz = kv.chybiZdroje;
            const kc = (c, n) => n + (c === 'zl' ? ' zl' : ' many');
            if (!cz) yield 'kolik jednotek chybí';
            const jenDnes = rjJenDnes(P, st) || !!r.trojky, viceZdroju = (P.zdroje || []).length > 1;

            const poZemich = cz || !jenDnes ? [] : yield* rjDnes(P, r.d, rjKolikVerbovat(rjBezRozpoctu(r.d), vz)).chybi();
            const moznosti = cz ? [] : jenDnes ? poZemich.filter(m => m.n != null) : yield* rjChybiJednotek(P, st, r);
            const posila = (m) => '+' + rjKusu(m.n, m.t) + (viceZdroju ? ' v ' + rjJmenoZdroje(m.zi) : '');
            const zemi = moznosti.map(m => m.zi).filter((z, i, a) => a.indexOf(z) === i);
            const bezRady = poZemich.some(m => !zemi.includes(m.zi));
            chybiTxt = cz
                ? 'chybí ' + cz.pres.map(p => kc(p[0], p[1])).join(' a ') + ' (' + kde + ') · nejlevnější verb na všechno ' + rjTri(cz.v)
                    + ' za ' + ['zl', 'mana'].filter(c => cz.cena[c] > 0).map(c => kc(c, cz.cena[c])).join(' + ')
                : moznosti.length && !bezRady
                ? 'chybí ' + (jenDnes ? zemi.map(z => moznosti.filter(m => m.zi === z).map(posila).join(' nebo ')).join(' a ')
                    : moznosti.map(posila).join(' nebo ')) + ' (' + kde + ')'
                : r.trojky && !poZemich.length ? kde + ' nevychází'
                : kde + ' nevyjde ani s ' + RJ_STROP_POSILY + ' jednotkami navíc';
        }

        const preposli = v.chyby.length ? yield* rjZkusPreposilani(P, st, vz, r.d) : [];
        const preposliTxt = preposli.length ? ' · s přeposíláním z ' + preposli.join(' nebo z ') + ' by vyšlo' : '';
        P.navrhInfo = !v.chyby.length
            ? `Navrhni: vychází · ${verbTxt}${kolTxt} · padne ${rjTri(padli)}${r.doma && !rjNic(r.doma) ? ' · doma zůstane ' + rjTri(r.doma) : ''}${rytirTxt}${hrdinaTxt}`
            : chybiTxt
                ? `Navrhni: nevyšlo — ${chybiTxt}${hrdinaTxt}${preposliTxt}`
                : `Navrhni: nevyšlo — ${v.chyby.length} ${v.chyby.length === 1 ? 'chyba' : 'chyb'} (viz níž)${preposliTxt}`;
    }

    function* rjZkusPreposilani(P, st, vz, d) {
        const S = P.sloty, cile = rjCileStruktury(P, st), kandidati = [];
        for (let dd = 0; dd + 1 < st.dny; dd++) {
            st.den[dd].forEach(x => {
                if (!S[x] || !S[x].zem || !rjUtociDal(S[x])) return;
                if (dd > 0 && !(cile[dd] || []).includes(x)) return;
                const y = st.dalsi[x];
                if (y && S[y] && S[y].zem) return;
                if ((cile[dd + 1] || []).some(c => rjDojde(rjJdeZKroku(P, x, c, d.jde)) && !rjStret(P, c))) kandidati.push(x);
            });
        }
        if (!kandidati.length) return [];
        const zaloha = JSON.stringify({ sloty: P.sloty, rozdel: P.rozdel, kolNavrh: P.kolNavrh });
        const vrat = () => { const o = JSON.parse(zaloha); P.sloty = o.sloty; P.rozdel = o.rozdel; P.kolNavrh = o.kolNavrh; };
        const out = [];
        for (const x of kandidati) {
            yield 'přeposílání z ' + x;
            P.sloty[x].dal = 'presun';
            try { if (!(yield* rjNavrhniBeh(P, vz)).v.chyby.length) out.push(x); } finally { vrat(); }
        }
        return out;
    }

    function* rjNavrhniBeh(P, vz) {
        if (Object.keys(rjTrojky(P, rjSt(P), rjVstupy().hotove)).length) return yield* rjNavrhniTrojky(P, vz);
        const r = yield* rjNavrhniVerb(P, vz), hlidane = rjHlidaObranu(P, rjSt(P), r.d.hotove);
        if (!hlidane.length) return r;

        if (!r.presne && r.v.chyby.some(c => /^obrana/.test(c.text))) yield* rjVerbProObranu(P, r, vz);
        rjNechDoma(P, r, hlidane);
        return r;
    }

    function* rjNavrhniTrojky(P, vz, bezKol) {
        let kolZ = null;
        if (!bezKol) {
            P.kolNavrh = null;
            if (P.kolMin) {
                const puvodni = rjKola(), nalezeno = yield* rjNejmeneKol(P, vz);
                if (nalezeno != null && nalezeno < puvodni) { kolZ = puvodni; P.kolNavrh = nalezeno; }
            }
        }
        const d = rjVstupy(), co = rjUspora(P), st = rjSt(P), S = P.sloty, jenDnes = rjJenDnes(P, st);
        const p = yield* rjPresnyVerb(P, d, vz, co), D = p.D, X = Object.keys(D.trojky), nZ = P.zdroje.length;
        const nuly = () => [0, 0, 0], utoky = p.kv.plan.utoky;
        X.forEach(x => {
            const w = utoky[x] || [0, 0, 0, 0], y = w[3] || 0;
            S[x].u = [w[0], w[1], w[2] - y];
            S[x].p = [0, 0, y];
            S[x].pj = P.zdroje.map(nuly);
            if (P.rozdel) delete P.rozdel[x];
            S[x].r = p.R ? !!p.R[x] : true;
        });
        const vysledek = (x) => rjSpocti(P, d).sloty[x];

        if (!p.R) X.forEach(x => {
            const a = vysledek(x);
            S[x].r = false;
            const b = vysledek(x);
            if (!a.ok || !b.ok || b.padli.some((q, i) => q > a.padli[i]) || rjObranaSlotu(b) < Math.min(rjObranaSlotu(a), rjCil(S[x]) || Infinity)) S[x].r = true;
        });

        const naDoraz = d.naDoraz || [], rec = p.kv.rozdeleni.map(a => a.slice()), pouzito = P.zdroje.map(nuly);
        X.forEach(x => { const i = st.zdroj(x); pouzito[i] = rjSecti(pouzito[i], rjSecti(S[x].u, S[x].p)); });
        for (const z of D.zeme.filter(q => q.hlida)) {
            const i = z.i;
            if (p.vyslo && (P.maxVerb || naDoraz[i]) && z.silny != null) {

                let lo = 0, hi = Math.max(0, z.limit - rec[i][0] - rec[i][1] - rec[i][2]);
                const zk = (n) => { const o = rec.map(a => a.slice()); o[i][z.silny] += n; const c = D.cena(o); return !p.strop || (c.zl <= p.strop.zl && c.mana <= p.strop.mana); };
                while (lo < hi) { const m = (lo + hi + 1) >> 1; if (zk(m)) lo = m; else hi = m - 1; }
                rec[i][z.silny] += lo;
            }
            const navic = rec[i].map((q, t) => t === 2 ? 0 : Math.max(0, q - Math.max(0, pouzito[i][t] - z.doma[t])));
            if (!rjNic(navic)) {
                const moje = X.filter(x => st.zdroj(x) === i);
                const x = moje.filter(q => S[q].maxv)[0] || moje.filter(q => p.kv.plan.nevysle[q])[0] || moje.filter(q => S[q].h)[0] || moje[0];
                const zbylo = rjPridejKTrojkam(P, d, x, navic, D.trojky[x]);
                rec[i] = rjOdecti(rec[i], zbylo);
                pouzito[i] = moje.reduce((a, q) => rjSecti(a, rjSecti(S[q].u, S[q].p)), [0, 0, 0]);
            }
            rec[i] = rjNezaporne(rjOdecti(pouzito[i], z.doma));
        }

        const H2 = Object.assign({}, d.hotove), pridavek = {}, zemeX = {};
        X.forEach(x => {
            const pj = {};
            if (jenDnes) P.zdroje.forEach((z, i) => { pj[i] = true; });
            else { pridavek[x] = S[x].p.slice(); S[x].p = [0, 0, 0]; zemeX[S[x].zem] = true; }
            H2[x] = { u: true, p: jenDnes, pj: pj };
        });
        const cena = D.cena(rec.map((a, i) => D.zeme[i].hlida ? a : [0, 0, 0])), roz = d.rozpocet || {};
        const zbyde = (mam, stoji) => mam > 0 ? Math.max(0.001, mam - stoji) : mam;
        const maTrojky = (i) => (d.zdroje[i].doma || [])[2] > 0 || rjSmiVerb(P.zdroje[i], 2);
        const d2 = Object.assign({}, d, {
            hotove: H2, pridavek: pridavek,
            naDoraz: naDoraz.map((q, i) => q && !D.zeme[i].hlida),
            rozpocet: { zl: zbyde(roz.zl, cena.zl), mana: zbyde(roz.mana, cena.mana) },

            jde: (odkud, kam, zitra) => !zitra && zemeX[kam] && P.zdroje.some((z, i) => String(z.zem) === String(odkud) && maTrojky(i))
                ? null : d.jde(odkud, kam, zitra),
            zdroje: d.zdroje.map((z, i) => {
                if (!D.zeme[i].hlida) return z;
                if (jenDnes) return Object.assign({}, z, { doma: [0, 0, 0], limitVerbu: 0 });
                const doma = (z.doma || nuly()).map(cislo), kusu = rec[i][0] + rec[i][1] + rec[i][2];
                const zbyva = rjNezaporne(rjOdecti(doma, pouzito[i])), v = [zbyva[0], zbyva[1], 0];
                return Object.assign({}, z, {
                    doma: v, leti: rjSecti((z.leti || nuly()).map(cislo), rjSecti(rjOdecti(doma, v), rec[i])),
                    limitVerbu: z.limitVerbu != null ? Math.max(0, z.limitVerbu - kusu) : z.limitVerbu,
                    priv: z.priv && z.priv.obyvatel != null ? Object.assign({}, z.priv, { obyvatel: z.priv.obyvatel - kusu }) : z.priv,
                    verbZ: [rjSmiVerb(z, 0), rjSmiVerb(z, 1), false] });
            })
        });
        const dalsi = !jenDnes || st.den[0].some(x => S[x].zem && !(H2[x] && H2[x].u));
        const r2 = dalsi ? yield* rjNavrhniVerb(P, vz, d2) : null;

        if (!jenDnes) X.forEach(x => { P.sloty[x].p = rjSecti(P.sloty[x].p, pridavek[x]); });
        const r = { d: d, v: rjSpocti(P, d), kolZ: kolZ, R: p.R, trojky: D.trojky, presne: jenDnes };
        r.kv = Object.assign({}, p.kv, { v: r.v.verb.verb.slice(), max: null,
            nevyslo: p.kv.nevyslo || !!(r2 && r2.kv.nevyslo), chybiZdroje: p.kv.chybiZdroje || (r2 ? r2.kv.chybiZdroje : null) });
        rjNechDoma(P, r, rjHlidaObranu(P, st, d.hotove).filter(x => !(x in D.trojky)));
        return r;
    }

    function rjPridejKTrojkam(P, d, x, navic, trojek) {
        const s = P.sloty[x], stret = rjStret(P, x), celkem = s.u[2] + s.p[2], puv = { u: s.u.slice(), p: s.p.slice() };
        const kusu = navic[0] + navic[1];
        for (let ven = 0; ven <= kusu; ven++) {
            const b = Math.min(navic[1], kusu - ven), a = kusu - ven - b;
            for (let c = Math.min(celkem, puv.u[2]); c >= 0; c--) {
                s.u = [puv.u[0] + a, puv.u[1] + b, c]; s.p = [puv.p[0], puv.p[1], 0];
                const z = rjSpocti(P, d).sloty[x], y = trojek - z.prezili[2];
                if (!z.ok || y < 0 || c + y > celkem || (stret && y > 0)) continue;
                const zbylo = [navic[0] - a, navic[1] - b, 0];
                s.p[2] = y;
                if (stret) return zbylo;
                s.p[0] += zbylo[0]; s.p[1] += zbylo[1];
                return [0, 0, 0];
            }
        }
        s.u = puv.u; s.p = puv.p;
        return navic;
    }

    function* rjVerbProObranu(P, r, vz) {
        const kv = r.kv, t0 = [0, 1, 2].filter(t => vz[t])[0];
        if (!kv.limit || !kv.vejde || P.maxVerb || t0 == null) return;
        const zaloha = JSON.stringify({ sloty: P.sloty, rozdel: P.rozdel });
        const kx = rjKolikVerbovat(r.d, vz), Z = rjZkousecka(P, r.d, kx, r.R), zkusene = {};
        for (const k of [0.8, 0.6, 0.4, 0.2, 0]) {
            const w = kx.v.map((n, t) => t === t0 ? 0 : Math.round(n * k));
            let lo = 0, hi = kx.limitT[t0];
            while (lo < hi) { const m = (lo + hi + 1) >> 1; w[t0] = m; if (kx.vejde(w)) lo = m; else hi = m - 1; }
            w[t0] = lo;
            if (zkusene[w.join()] || !kx.vejde(w)) continue;
            zkusene[w.join()] = true;
            yield 'verb kvůli obraně';
            if (!(yield* Z.presne(w))) continue;
            const maly = yield* rjNejmensiVerb(P, r.d, rjKvS(kx, w), r.R);
            const v = yield* rjHledej(P, r.d, maly, r.R);
            if (v.chyby.some(c => /nestačí/.test(c.text))) continue;
            r.kv = Object.assign(maly, { max: null }); r.v = v;
            return;
        }
        const o = JSON.parse(zaloha); P.sloty = o.sloty; P.rozdel = o.rozdel;
    }

    function rjNechDoma(P, r, hlidane) {
        const st = rjSt(P), S = P.sloty, H = r.d.hotove || {}, naDoraz = r.d.naDoraz || [];
        const chyby = (v) => { let o = 0; v.chyby.forEach(c => { const m = /nestačí o (\d+)/.exec(c.text); o += (/^obrana/.test(c.text) ? 1e6 : 1e9) + (m ? +m[1] : 0); }); return o; };
        const pred = chyby(r.v);
        let zmena = false;
        if (!P.maxVerb) hlidane.filter(x => !(st.denKroku[x] || 0) && !naDoraz[st.zdroj(x)]).forEach(x => {
            const hx = H[x] || { pj: {} }, z = r.v.sloty[x];

            if (!z || !z.ok || rjObranaSlotu(z) < rjCil(S[x])) return;
            const kose = [].concat(hx.p ? [] : [S[x].p], (S[x].pj || []).filter((a, i) => !hx.pj[i] && !naDoraz[i]), [S[x].u]).filter(Array.isArray);
            const jde = () => chyby(rjSpocti(P, r.d)) <= pred;
            const osekej = () => {
                for (let t = 0; t < 3; t++) kose.forEach(a => {
                    let lo = 0, hi = cislo(a[t]);
                    while (lo < hi) { const m = (lo + hi) >> 1; a[t] = m; if (jde()) hi = m; else lo = m + 1; }
                    a[t] = lo;
                });
            };
            const stav = () => kose.map(a => a.map(cislo)), vrat = (s) => kose.forEach((a, i) => { for (let t = 0; t < 3; t++) a[t] = s[i][t]; });
            const kusu = (s) => s.reduce((q, a) => q + a[0] + a[1] + a[2], 0);
            const puvodni = stav();
            osekej();
            let nej = stav();

            if (!hx.p && !hx.u && !rjNic(nej[0])) {
                vrat(puvodni);
                for (let t = 0; t < 3; t++) { S[x].u[t] = cislo(S[x].u[t]) + puvodni[0][t]; S[x].p[t] = 0; }
                if (jde()) { osekej(); const b = stav(); if (kusu(b) <= kusu(nej)) nej = b; }
                vrat(nej);
            }
            if (JSON.stringify(nej) !== JSON.stringify(puvodni)) zmena = true;
        });
        if (zmena) {
            r.v = rjSpocti(P, r.d);
            r.kv = Object.assign({}, r.kv, { v: r.v.verb.verb.slice() });
        }

        r.doma = r.v.verb.zdroje.reduce((a, z) => rjSecti(a, rjNezaporne(rjOdecti(z.doma, z.zDomova))), [0, 0, 0]);
    }

    function* rjNavrhniVerb(P, vz, dane) {

        let kolZ = null;
        if (!dane) P.kolNavrh = null;
        if (P.kolMin && !dane) {
            const puvodni = rjKola(), nalezeno = yield* rjNejmeneKol(P, vz);
            if (nalezeno != null && nalezeno < puvodni) { kolZ = puvodni; P.kolNavrh = nalezeno; }
        }
        const d = dane || rjVstupy(), co = rjUspora(P);
        if (rjJenDnes(P, rjSt(P))) {
            const p = yield* rjPresnyVerb(P, d, vz, co);

            const presunem = p && p.kv.nevyslo && P.zdroje.length > 1 && P.zdroje.some(z => z.jinam)
                && rjHlidaObranu(P, rjSt(P), d.hotove).length > 0;
            if (p && !presunem) return { d: d, kv: p.kv, v: yield* rjHledej(P, d, p.kv, p.R), kolZ: kolZ, R: p.R, presne: true };
        }
        let kv = rjKolikVerbovat(d, vz), v, R = null;
        if (P.omezRytire) {

            const vsichni = {};
            Object.keys(P.sloty).forEach(x => { if (P.sloty[x].zem) vsichni[x] = true; });
            kv = yield* rjVerbDoRozpoctu(P, d, vz, kv, vsichni);
            v = yield* rjBudget(P, d, kv);
            R = {};
            Object.keys(v.sloty).forEach(x => { R[x] = !!P.sloty[x].r; });
        } else if (!co) kv = yield* rjVerbDoRozpoctu(P, d, vz, kv, null);

        const levny = co && !kv.nevyslo ? yield* rjNejlevnejsiVerb(P, d, vz, kv, R, co) : null;
        if (levny) kv = levny;
        else {
            if (co && !P.omezRytire) kv = yield* rjVerbDoRozpoctu(P, d, vz, kv, null);
            if (kv.limit != null && !P.maxVerb && !kv.nevyslo) kv = yield* rjNejmensiVerb(P, d, kv, R);
        }
        v = yield* rjHledej(P, d, kv, R);
        const r = { d: d, kv: kv, v: v, kolZ: kolZ, R: R };

        const snimek = () => JSON.stringify({ sloty: P.sloty, rozdel: P.rozdel }), st = rjSt(P);
        const obnov = (s) => { const o = JSON.parse(s); P.sloty = o.sloty; P.rozdel = o.rozdel; };
        const stare = snimek(), p = yield* rjPresneViceDnu(P, d, vz, co, r);
        if (p) {
            const q = { d: d, kv: p.kv, v: p.v, kolZ: kolZ, R: p.R };
            if (rjLexMensi(rjSkoreNavrhu(P, st, q), (() => { const s = snimek(); obnov(stare); const z = rjSkoreNavrhu(P, st, r); obnov(s); return z; })())) return q;
        }
        obnov(stare);
        return r;
    }

    const rjLexMensi = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };

    function rjSkoreNavrhu(P, st, r) {
        const v = r.v;
        let jine = 0, nestaci = 0, chybi = 0;
        v.chyby.forEach(c => { const m = /nestačí o (\d+)/.exec(c.text); if (m) { chybi += +m[1]; nestaci += /^obrana/.test(c.text) ? 0.001 : 1; } else if (c.slot !== 'verb') jine++; });
        const out = [jine, nestaci, chybi];
        if (P.omezRytire) {
            const sR = Object.keys(v.sloty).filter(x => v.sloty[x].pu && P.sloty[x].r);
            const den = (dd) => sR.filter(x => (st.denKroku[x] || 0) === dd).length;
            out.push(den(0), sR.length, den(1), den(2));
        }
        const padli = Object.keys(v.sloty).reduce((s, k) => rjSecti(s, v.sloty[k].padli), [0, 0, 0]);
        const verb = r.kv.v || [0, 0, 0], co = rjUspora(P);

        if (co) out.push(co === 'zl' ? v.verb.zlato + v.verb.domyZlato : v.verb.mana);
        if (r.trojky && !co) out.push(padli[2]);
        out.push(verb[0] + verb[1] + verb[2], padli[2], padli[1], padli[0]);
        return out;
    }

    const RJ_STROP_POSILY = 200;
    const RJ_JEDNOTKY = [['jednička', 'jedničky', 'jedniček'], ['dvojka', 'dvojky', 'dvojek'], ['trojka', 'trojky', 'trojek']];
    const rjKusu = (n, t) => n + ' ' + RJ_JEDNOTKY[t][n === 1 ? 0 : n < 5 ? 1 : 2];

    function* rjChybiJednotek(P, st, r) {
        const d = r.d, kv = r.kv;
        const zaloha = JSON.stringify({ sloty: P.sloty, rozdel: P.rozdel });
        const smi = kv.smi || rjSmiVerbZdroju(d.zdroje);
        const projde = function* (zi, t, n) {
            const navic = [0, 0, 0]; navic[t] = n;
            const d2 = Object.assign({}, d, { zdroje: d.zdroje.map((z, i) => i !== zi ? z
                : Object.assign({}, z, { doma: rjSecti((z.doma || [0, 0, 0]).map(cislo), navic) })) });
            const ok = !(yield* rjHledej(P, d2, kv, r.R, true)).chyby.some(c => /nestačí/.test(c.text));
            const o = JSON.parse(zaloha); P.sloty = o.sloty; P.rozdel = o.rozdel;
            return ok;
        };
        const nej = {};
        for (let zi = 0; zi < (d.zdroje || []).length; zi++) {
            const pouziva = st.den[0].some(x => P.sloty[x] && P.sloty[x].zem && st.zdroj(x) === zi) || (P.zdroje[zi] || {}).jinam;
            if (!pouziva) continue;
            let stupne = [0, 1, 2].filter(t => smi[zi] && smi[zi][t]);
            if (!stupne.length) stupne = [0];
            for (const t of stupne) {
                let spatne = 0, dobre = 1;
                while (dobre < RJ_STROP_POSILY && !(yield* projde(zi, t, dobre))) { spatne = dobre; dobre *= 2; }
                if (dobre >= RJ_STROP_POSILY) { dobre = RJ_STROP_POSILY; if (!(yield* projde(zi, t, dobre))) continue; }
                while (dobre - spatne > 1) { const m = (spatne + dobre) >> 1; if (yield* projde(zi, t, m)) dobre = m; else spatne = m; }
                if (!nej[t] || dobre < nej[t].n) nej[t] = { zi: zi, t: t, n: dobre };
            }
        }
        return [0, 1, 2].filter(t => nej[t]).map(t => nej[t]);
    }

    const rjSecti = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    const rjOdecti = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const rjNic = (a) => !a[0] && !a[1] && !a[2];
    const rjNezaporne = (a) => a.map(n => Math.max(0, n));

    function rjSpocti(plan, d) {
        const S = plan.sloty, st = rjSt(plan), out = { sloty: {}, chyby: [], cile: {} };
        const pocty = (a) => (a || [0, 0, 0]).map(n => Math.max(0, parseInt(n, 10) || 0));
        const chyba = (slot, text) => out.chyby.push({ slot: slot, text: text });

        if ((plan.vetve || []).length > rjMaxVetvi(st.dny)) {
            chyba('verb', 'na ' + st.dny + (st.dny > 1 ? ' dny' : ' den') + ' jde nejvýš ' + rjMaxVetvi(st.dny)
                + ' útoků dnes, plán jich má ' + plan.vetve.length + ' — některé uber nebo zkrať plán o den');
        }

        rjCileVPlanu(plan, st).forEach(kroky => {
            if (kroky.length > 1) chyba(kroky[1], kroky.join(' a ') + ' útočí na stejnou zem');
        });
        const nZ = (plan.zdroje || []).length;
        const zombieCislo = (fn, x, dny) => fn ? fn(x, dny) : 0;

        let hrdinaZ = null;
        const hrdinaDen0 = st.den[0].filter(x => S[x] && S[x].zem && S[x].h);
        if (hrdinaDen0.length > 1) chyba(hrdinaDen0[1], 'hrdina může jít jen s jedním útokem');
        if (hrdinaDen0.length) hrdinaZ = hrdinaDen0[0];

        const H = d.hotove || {};
        const zDomova = plan.zdroje.map(() => [0, 0, 0]);
        st.den[0].forEach(x => {
            const s = S[x];
            if (!s || !s.zem) return;
            const u = pocty(s.u), pVl = pocty(s.p), zi = st.zdroj(x);

            const pZ = {};
            let p = pVl;
            if (s.stret && !rjNic(pVl)) {
                chyba(x, 'Střet!: přesun bokem by při prohře zůstal nepříteli — pošli to útokem');
            }
            rjJinam(plan, st, x).forEach(i => {
                const q = pocty((s.pj || [])[i]);
                if (rjNic(q)) return;
                if (s.stret) {
                    chyba(x, 'Střet!: přesun z ' + (rjJmeno((plan.zdroje[i] || {}).zem) || ('zdroje ' + (i + 1)))
                        + ' by při prohře zůstal nepříteli');
                }
                pZ[i] = q; p = rjSecti(p, q);

                if (!rjDojde(rjJinamJak(plan, st, x, i, d.jde))) {
                    chyba(x, 'přesun z ' + (rjJmeno((plan.zdroje[i] || {}).zem) || ('zdroje ' + (i + 1)))
                        + ' sem nejde — není to soused ani soused země, se kterou máš volný průchod');
                }
            });
            if ((d.pridavek || {})[x]) p = rjSecti(p, d.pridavek[x]);
            const pu = d.puNa(x, 0);
            const sila = d.sila(u, x === hrdinaZ, !!s.r, !!s.w, ((d.zdroje || [])[zi] || {}).st);
            const padli = pu ? rjZtraty(u, sila, pu.pu) : [0, 0, 0];
            const prezili = rjNezaporne(rjOdecti(u, padli));
            const ok = !!pu && sila >= pu.pu;
            if (pu && !ok) chyba(x, 'útok nestačí o ' + (pu.pu - sila));
            const hx = H[x] || { pj: {} };
            if (!hx.u) zDomova[zi] = rjSecti(zDomova[zi], u);
            if (!hx.p) zDomova[zi] = rjSecti(zDomova[zi], pVl);
            Object.keys(pZ).forEach(i => { if (!hx.pj[i]) zDomova[i] = rjSecti(zDomova[i], pZ[i]); });

            const zombie = ok ? zombieCislo(d.zombie, x, 0) : 0;
            const zPlan = d.zombieDoPlanu === false ? 0 : zombie;
            out.sloty[x] = { den: 0, zdroj: zi, presunVl: pVl, presunZ: pZ, u: u, hrdina: x === hrdinaZ, pu: pu, sila: sila, padli: padli,
                             prezili: prezili, presun: p, ok: ok, zombie: zombie, zombieMimo: zombie > 0 && !zPlan,
                             prisun: [0, 0, 0], zitra: ok ? rjSecti(rjSecti(prezili, p), [zPlan, 0, 0]) : [0, 0, 0] };
        });

        for (let dd = 1; dd < st.dny; dd++) {
            const cile = st.den[dd].filter(y => {
                const x = st.pred[y];
                return out.sloty[x] && rjUtociDal(S[x]) && S[y] && S[y].zem;
            });
            out.cile[dd] = cile;
            let hrdinaNovy = null;
            cile.forEach(y => {
                const x = st.pred[y], s = S[y], zdroj = out.sloty[x];
                const u = zdroj.zitra.slice();
                const pu = d.puNa(y, dd);

                const sHrdinou = hrdinaZ === x && !s.hz;
                if (sHrdinou) hrdinaNovy = y;
                const sila = d.sila(u, sHrdinou, !!s.r, !!s.w);
                const padli = pu ? rjZtraty(u, sila, pu.pu) : [0, 0, 0];
                const prezili = rjNezaporne(rjOdecti(u, padli));
                const ok = !!pu && sila >= pu.pu;
                if (pu && !ok) chyba(y, 'útok nestačí o ' + (pu.pu - sila));
                zdroj.zbyde = [0, 0, 0];
                const zombie = ok ? zombieCislo(d.zombie, y, dd) : 0;
                const zombieMax = ok && d.zombieMax ? d.zombieMax(y, dd) : zombie;
                const zPlan = d.zombieDoPlanu === false ? 0 : zombie;
                out.sloty[y] = { den: dd, z: x, zdroj: st.zdroj(y), u: u, hrdina: sHrdinou, pu: pu, sila: sila, padli: padli,
                                 prezili: prezili, presun: [0, 0, 0], ok: ok, zombie: zombie, zombieMax: zombieMax,
                                 zombieMimo: zombie > 0 && !zPlan, prisun: [0, 0, 0],
                                 zitra: ok ? rjSecti(prezili, [zPlan, 0, 0]) : [0, 0, 0] };
            });

            st.den[dd - 1].forEach(x => {
                const zdroj = out.sloty[x];
                if (!zdroj || S[x].dal !== 'presun') return;
                let poslano = [0, 0, 0];
                const roz = (plan.rozdel && plan.rozdel[x]) || {};
                const posli = (y, v) => {
                    if (rjNic(v)) return;
                    poslano = rjSecti(poslano, v);
                    if (out.sloty[y].ok) out.sloty[y].zitra = rjSecti(out.sloty[y].zitra, v);
                    out.sloty[y].prisun = rjSecti(out.sloty[y].prisun, v);
                };
                cile.forEach(y => {
                    if (roz[y] === '*') return;
                    const v = pocty(roz[y]);
                    posli(y, v);
                    if (!rjNic(v) && S[y] && S[y].stret) {
                        chyba(x, 'Střet!: přeposílka do ' + y + ' by při prohře zůstala nepříteli');
                    }

                    if (!rjNic(v) && !rjDojde(rjJdeZKroku(plan, x, y, d.jde))) {
                        chyba(x, 'přeposílka do ' + y + ' ' + (rjJmenoSlotu(y) || '')
                            + ' nejde — z ' + (rjJmenoSlotu(x) || x) + ' to není soused ani soused souseda');
                    }
                });

                cile.forEach(y => { if (roz[y] === '*') posli(y, rjNezaporne(rjOdecti(zdroj.zitra, poslano))); });
                const zbyde = rjOdecti(zdroj.zitra, poslano);
                if (zbyde.some(n => n < 0)) chyba(x, 'přeposílá se víc, než v ' + x + ' bude');
                zdroj.zbyde = rjNezaporne(zbyde);
                zdroj.chybi = rjNezaporne(rjOdecti([0, 0, 0], zbyde));
                zdroj.poslano = poslano;
            });

            st.den[dd - 1].forEach(x => {
                const z = out.sloty[x], y = st.dalsi[x];
                if (!z || !rjUtociDal(S[x]) || !y || (S[y] && S[y].zem)) return;
                z.silaDalsi = d.sila(z.zitra, hrdinaZ === x && !(S[y] && S[y].hz), !!(S[y] && S[y].r), !!(S[y] && S[y].w));
            });
            hrdinaZ = hrdinaNovy;
        }

        rjHlidaObranu(plan, st, H).forEach(x => {
            const z = out.sloty[x];
            if (!z || !z.ok) return;
            const cil = rjCil(S[x]), mam = d.obrana(z.zitra[0], z.zitra[1], z.zitra[2], z.hrdina);
            if (mam < cil) chyba(x, 'obrana nestačí o ' + (cil - mam) + ' (chceš ' + cil + ')');
        });

        const T3 = rjTrojky(plan, st, H);
        Object.keys(T3).forEach(x => {
            const z = out.sloty[x];
            if (z && z.ok && z.zitra[2] !== T3[x]) chyba(x, 'trojek zbude ' + z.zitra[2] + ' místo ' + T3[x]);
        });

        Object.keys(out.sloty).forEach(x => { const z = out.sloty[x]; if (!z.zbyde) z.zbyde = z.zitra.slice(); });

        const ceny = d.ceny || [[0, 0], [0, 0], [0, 0]];
        const zd = plan.zdroje.map((zz, i) => {
            const di = (d.zdroje || [])[i] || {};
            const doma = pocty(di.doma);
            const verb = rjNezaporne(rjOdecti(zDomova[i], doma));
            const zlato = verb[0] * ceny[0][0] + verb[1] * ceny[1][0] + verb[2] * ceny[2][0];
            const mana = verb[0] * ceny[0][1] + verb[1] * ceny[1][1] + verb[2] * ceny[2][1];
            const celkem = verb[0] + verb[1] + verb[2];

            const kde = () => nZ > 1 ? ' (' + (rjJmeno(zz.zem) || ('zdroj ' + (i + 1))) + ')' : '';

            for (let t = 0; t < 3; t++) {
                if (verb[t] > 0 && !rjSmiVerb(zz, t)) {
                    chyba('verb', 'verb ' + verb[t] + ' × ' + (t + 1) + '. stupeň' + kde()
                        + ' — ta zem ho má odškrtnutý' + (RJ_CECH[t] ? ' (' + RJ_CECH[t].cz + ')' : ''));
                }
            }

            let maxVerb = null, domy = null;
            if (di.limitVerbu != null) {

                maxVerb = di.limitVerbu;
                if (celkem > maxVerb) chyba('verb', 'verb ' + celkem + ' je přes zadaný limit ' + maxVerb + kde());
            } else if (di.priv && di.priv.obyvatel != null && di.priv.domu != null) {

                maxVerb = Math.max(0, Math.floor(di.priv.obyvatel - d.rezerva * (di.priv.domu + (di.priv.dokupRust || 0))));
                if (celkem > maxVerb) chyba('verb', 'verb ' + celkem + ' je přes limit ' + maxVerb + ' (obyvatelé − ' + Math.round(d.rezerva * 100) + ' % domů)' + kde());

                const letiN = pocty(di.leti).reduce((a, b) => a + b, 0);
                const vojaku = doma[0] + doma[1] + doma[2] + celkem + letiN;
                const potreba = Math.ceil(vojaku / (1 - d.rezerva) - 1e-9);
                const dokup = Math.max(0, potreba - di.priv.domu);
                domy = { vojaku: vojaku, potreba: potreba, mas: di.priv.domu, dokup: dokup,
                         zlato: dokup && d.cenaDomu ? d.cenaDomu(di.priv.domu, dokup) : 0 };
            }

            const stavbyZl = rjCenaStaveb(zz, 'zl') + rjCenaCechu(verb) + rjCenaPorodu(di.priv, 'zl');
            return { zDomova: zDomova[i], doma: doma, verb: verb, celkem: celkem,
                     zlato: zlato, mana: mana, maxVerb: maxVerb, domy: domy, priv: di.priv || null,
                     stavbyZl: stavbyZl, stavbyMana: rjCenaStaveb(zz, 'mana') + rjCenaPorodu(di.priv, 'mana') };
        });
        const soucet = (k) => zd.reduce((a, z) => rjSecti(a, z[k]), [0, 0, 0]);
        const zlato = zd.reduce((a, z) => a + z.zlato, 0), mana = zd.reduce((a, z) => a + z.mana, 0);
        const domyZlato = zd.reduce((a, z) => a + (z.domy ? z.domy.zlato : 0), 0);
        const stavbyZlato = zd.reduce((a, z) => a + z.stavbyZl, 0);
        const stavbyMana = zd.reduce((a, z) => a + z.stavbyMana, 0);
        const maxima = zd.filter(z => z.maxVerb != null);

        let rozpocet = null;
        if (d.rozpocet && (d.rozpocet.zl > 0 || d.rozpocet.mana > 0)) {
            const zlatoCelkem = zlato + domyZlato;
            rozpocet = { zl: d.rozpocet.zl, mana: d.rozpocet.mana,

                         zbyvaZl: d.rozpocet.zl > 0 ? d.rozpocet.zl - zlatoCelkem : null,
                         zbyvaMana: d.rozpocet.mana > 0 ? d.rozpocet.mana - mana : null };
            if (rozpocet.zbyvaZl < 0 || rozpocet.zbyvaMana < 0) {
                chyba('verb', 'na verb a domy chybí ' + [rozpocet.zbyvaZl < 0 ? (-rozpocet.zbyvaZl) + ' zl' : '',
                    rozpocet.zbyvaMana < 0 ? (-rozpocet.zbyvaMana) + ' many' : ''].filter(Boolean).join(' a '));
            }
        }
        out.verb = { zDomova: soucet('zDomova'), doma: soucet('doma'), verb: soucet('verb'),
                     celkem: zd.reduce((a, z) => a + z.celkem, 0), rozpocet: rozpocet, zlato: zlato, mana: mana,
                     maxVerb: maxima.length ? maxima.reduce((a, z) => a + z.maxVerb, 0) : null,
                     domy: nZ === 1 ? zd[0].domy : null, domyZlato: domyZlato,
                     stavbyZlato: stavbyZlato, stavbyMana: stavbyMana, zdroje: zd };
        out.den1Cile = out.cile[1] || [];
        return out;
    }

    const RJ_NS = 'rozjezd', RJ_KLIC = 'plan', RJ_KLIC_VLASTNI = 'plan-vlastni', RJ_KLIC_REZIM = 'vlastni';
    const rjKlic = () => rjVlastni ? RJ_KLIC_VLASTNI : RJ_KLIC;

    const RJ_PLATNOST = 3 * 24 * 3600 * 1000;

    const RJ_NARUST = 18, RJ_OBYV_DEN = 1;
    let rjPlan = null, rjData = null, rjOkno = null, rjKoren = null;

    let rjKarta = false;
    let rjBeh = null;
    let rjZastaveno = false;

    let rjHrdinove = null, rjHrdinoveZ = null, rjHrdinoveKdy = 0;

    const RJ_REZIM = 'de_rozjezd_rezim', RJ_POZICE = 'de_rozjezd_pozice', RJ_SIRKA = 'de_rozjezd_sirka';

    const RJ_MIN_SIRKA = 520, RJ_VYCHOZI_SIRKA = 1440, RJ_VIDET = 80, RJ_OKRAJ = 6;
    const rjRezim = () => { try { return sessionStorage.getItem(RJ_REZIM) || 'plne'; } catch (e) { return 'plne'; } };
    const rjNastavRezim = (r) => { try { sessionStorage.setItem(RJ_REZIM, r); } catch (e) { } };
    const rjSbaleno = () => /^sbalene/.test(rjRezim());
    const rjZaklad = () => rjRezim().replace(/^sbalene:?/, '') || 'plne';

    function rjVychozi() {

        const P = { v: 2, hrdina: '', heroAbs: 0, heroPct: 0, rozpocetZl: 0, rozpocetMana: 0,
                    navrhInfo: '', kol: '', zombie: true, omezRytire: false, budgetZl: false, budgetMana: false, maxVerb: false,
                    rasa: raceName, zdroje: [{ zem: '', dom: ['', '', ''], limit: '', verbZ: RJ_VERB_VYCHOZI.slice() }], vetve: [], dny: 1,
                    sloty: {}, rozdel: {} };
        rjPouzijStrukturu(P, { dny: 1, zdroju: 1, vetve: [{ zdroj: 0, dal: [] }] });
        return P;
    }

    const RJ_POLE_PLANU = ['heroAbs', 'heroPct', 'hrdina', 'rozpocetZl', 'rozpocetMana', 'navrhInfo', 'kol', 'kolMin', 'kolNavrh', 'stavbyVidet', 'porodVidet',
                           'zombie', 'omezRytire', 'budgetZl', 'budgetMana', 'maxVerb', 'rasa', 'odemknuto', 'den0', 'heroZ'];

    function rjZPlanuV1(ul) {
        const v = rjVychozi();
        RJ_POLE_PLANU.forEach(k => { if (ul[k] != null) v[k] = ul[k]; });
        v.den0 = null;
        v.zdroje = [{ zem: ul.domov || '', dom: ul.dom || [0, 0, 0], limit: ul.limit != null ? ul.limit : '',
                      verbZ: rjVerbZUlozeny(null, ul) }];
        v.dny = 3;
        v.vetve = [{ zdroj: 0, kroky: ['A', 'D', 'G'] }, { zdroj: 0, kroky: ['B', 'E', 'H'] }, { zdroj: 0, kroky: ['C', 'F', 'I'] }];
        v.sloty = {};
        'ABCDEFGHI'.split('').forEach(x => {
            const s = Object.assign(rjNovySlot(), (ul.sloty || {})[x] || {});
            s.dal = rjDal(s);
            v.sloty[x] = s;
        });

        if (!(ul.sloty && ul.sloty.C && ul.sloty.C.dal)) v.sloty.C.dal = 'presun';
        v.rozdel = ul.rozdel || {};
        return v;
    }

    function rjNactiPlan() {
        const ul = window.DarkElfUtils.Cache.get(RJ_NS, rjKlic());
        if (!ul) return rjVychozi();
        if (ul.v === 1) return rjZPlanuV1(ul);
        if (ul.v !== 2 || !Array.isArray(ul.vetve) || !Array.isArray(ul.zdroje) || !ul.zdroje.length) return rjVychozi();
        const v = rjVychozi();
        RJ_POLE_PLANU.forEach(k => { if (ul[k] != null) v[k] = ul[k]; });

        v.den0 = ul.den0 != null ? ul.den0 : null;

        v.zdroje = ul.zdroje.map(z => ({ zem: z.zem || '',
            dom: [0, 1, 2].map(i => { const x = (z.dom || [])[i]; return (x === '' || x == null || cislo(x) === 0) ? '' : cislo(x); }),
            limit: z.limit != null ? z.limit : '', jinam: !!z.jinam, verbZ: rjVerbZUlozeny(z, ul),
            st: (z.st && typeof z.st === 'object') ? z.st : {},
            po: (z.po && typeof z.po === 'object') ? z.po : {} }));
        v.vetve = ul.vetve.filter(b => Array.isArray(b.kroky) && b.kroky.length)
            .map(b => ({ zdroj: Math.min(cislo(b.zdroj), v.zdroje.length - 1), kroky: b.kroky.slice(0, 3) }));
        v.dny = Math.min(3, Math.max(1, cislo(ul.dny) || 1));
        v.sloty = {};
        v.vetve.forEach(b => {
            while (b.kroky.length < 3) b.kroky.push(rjVolnyStitek(v));
            b.kroky.forEach(x => { v.sloty[x] = Object.assign(rjNovySlot(), (ul.sloty || {})[x] || {}); });
        });

        const st = rjSt(v);
        Object.keys(v.sloty).forEach(x => {
            const s = v.sloty[x];
            if (s.pz != null && s.pz !== '' && +s.pz !== st.zdroj(x) && +s.pz < v.zdroje.length) {
                s.pj = v.zdroje.map(() => [0, 0, 0]);
                s.pj[+s.pz] = (s.p || [0, 0, 0]).slice();
                s.p = [0, 0, 0];
                v.zdroje[+s.pz].jinam = true;
            }
            delete s.pz;
        });
        v.rozdel = ul.rozdel || {};
        return v;
    }

    function rjUloz() {
        rjZastaveno = false;
        window.DarkElfUtils.Cache.set(RJ_NS, rjKlic(), rjPlan, Date.now() + RJ_PLATNOST);
    }

    async function rjNactiData() {
        const M = window.DarkElfUtils.MapAPI;
        let mapa = null;
        try { mapa = await M.fetch(); } catch (e) {  }
        try { await window.DarkElfUtils.TreatiesAPI.fetch(); } catch (e) {  }
        const ja = M.getMe();
        const h = (M.getHeader && M.getHeader()) || (mapa && mapa.hlavicka) || {};
        const zeme = (mapa && mapa.zeme) || [];
        const moje = !ja ? [] : zeme.filter(z => (ja.id && String(z.id_hrac) === ja.id)
            || (!ja.id && ja.jmeno && z.hrac === ja.jmeno));
        return { ja: ja, den: parseInt(h.den, 10), pocasi: parseInt(h.pocasi_domy, 10) || 100,
                 moje: moje.map(z => ({ id: String(z.id), jmeno: z.zeme || ('zem ' + z.id) })) };
    }

    function rjSousedniNeutralky(id) {
        if (!id) return [];
        const M = window.DarkElfUtils.MapAPI, N = window.DarkElfUtils.NeutralAPI;
        return window.DarkElfUtils.TreatiesAPI.getNeighbors(id).map(String)
            .map(s => M.getCountry(s)).filter(z => N.jeNeutralka(z))
            .sort((a, b) => a.min_utok - b.min_utok)
            .map(z => ({ id: String(z.id), jmeno: z.zeme || ('zem ' + z.id), pu: z.min_utok, bonus: z.bonus_obrana || 0 }));
    }

    function rjDosah(id, zitra) {
        if (!id) return null;
        const T = window.DarkElfUtils.TreatiesAPI, M = window.DarkElfUtils.MapAPI;

        const budouci = typeof zitra === 'string' ? zitra.split(',') : [];
        const maHrace = (s) => budouci.indexOf(String(s)) > -1
            || !!((T.getCountry(s) || {}).id_hrace || (M && M.getCountry && (M.getCountry(s) || {}).id_hrac));
        const zem = T.getCountry(id);
        if (!zem) return null;
        const out = new Map();
        T.getNeighbors(id).map(String).forEach(n => out.set(n, { jak: 'soused' }));
        const pr = zem.private;

        [['vp'], ['lze']].forEach(([jak]) => {
            for (let i = 1; i <= 10; i++) {
                const soused = zem['s' + i];
                if (soused == null) continue;
                if (!zitra) {
                    if (!pr) continue;

                    const dosluh = pr['d' + i];
                    const plati = dosluh && dosluh !== pr['sm' + i] ? dosluh : pr['sm' + i];
                    const prochod = plati === window.DarkElfUtils.TreatiesAPI.TREATY_PASSAGE;
                    if (jak === 'vp' ? !prochod : !!plati) continue;
                } else if (jak === 'vp') {
                    continue;
                }
                if (jak === 'lze' && !maHrace(soused)) continue;
                T.getNeighbors(soused).map(String).forEach(n => {
                    if (String(n) === String(id) || out.has(n)) return;
                    out.set(n, { jak: jak, pres: String(soused) });
                });
            }
        });
        return out;
    }

    let rjDosahy = {}, rjDosahSnimek = null;

    function rjJdeZZeme(odkud, kam, zitra) {
        if (!odkud || !kam) return undefined;
        if (String(odkud) === String(kam)) return { jak: 'soused' };
        const snimek = window.DarkElfUtils.Cache.get('api', 'treaties_json');
        if (snimek !== rjDosahSnimek) { rjDosahy = {}; rjDosahSnimek = snimek; }
        const klic = (zitra ? 'z' + zitra : 'd') + '|' + odkud;
        if (!(klic in rjDosahy)) rjDosahy[klic] = rjDosah(odkud, zitra);
        const d = rjDosahy[klic];
        if (!d) return undefined;
        return d.get(String(kam)) || null;
    }

    function rjDosahPamet() {
        const m = {};
        return (odkud, kam, zitra) => {
            const k = (zitra ? 'z' + zitra : 'd') + '|' + odkud + '>' + kam;
            if (!(k in m)) m[k] = rjJdeZZeme(odkud, kam, zitra);
            return m[k];
        };
    }

    function rjNaDoraz(P) {
        const st = rjSt(P);
        return (P.zdroje || []).map((z, i) => st.den[0].some(x => st.zdroj(x) === i && (P.sloty[x] || {}).maxv));
    }

    function rjSlotyMax(P) {
        const st = rjSt(P), S = P.sloty, out = [];
        st.den[0].filter(k => (S[k] || {}).maxv && S[k].zem).forEach(x => {
            const vet = (P.vetve || []).filter(b => (b.kroky || []).indexOf(x) > -1)[0];
            const kroky = (vet ? vet.kroky : [x]).filter(k => S[k] && S[k].zem);
            const konec = kroky.length ? kroky[kroky.length - 1] : null;
            if (konec && out.indexOf(konec) < 0) out.push(konec);
        });
        return out;
    }

    const rjDal = (s) => ((s || {}).dal === 'presun' || (s || {}).dal === 'nic') ? s.dal : 'utok';
    const rjUtociDal = (s) => rjDal(s) === 'utok';

    const rjStret = (P, x) => !!((P.sloty || {})[x] || {}).stret;

    const rjDojde = (v) => v !== null;

    function rjPopisCesty(v, odkud, kam) {
        if (v === undefined || !v) {
            return { znacka: v === undefined ? '' : ' ✖',
                     popis: v === undefined ? '' : odkud + ' na ' + kam + ' nedosáhne — není to soused'
                            + ' ani soused země, přes kterou by se dalo projít' };
        }
        if (v.jak === 'soused' || v.jak === 'vp') {
            return { znacka: '', popis: v.jak === 'vp' ? 'Projde přes ' + rjJmeno(v.pres) + ' (máš tam volný průchod)' : '' };
        }
        return { znacka: ' <span class="rj-sedy">VP</span>',
                 popis: 'Vede to přes ' + rjJmeno(v.pres) + ' — domluv si tam volný průchod.'
                        + ' Když mezi nimi žádná smlouva není, platí hned.' };
    }

    function rjJinamJak(P, st, x, zi, jde) {
        const z = P.zdroje[zi], cil = (P.sloty[x] || {}).zem;
        if (!z || !z.zem || !cil) return undefined;
        return (jde || rjJdeZZeme)(z.zem, cil, false);
    }

    function rjJdeZKroku(P, x, y, jde) {
        const a = (P.sloty[x] || {}).zem, b = (P.sloty[y] || {}).zem;
        if (!a || !b) return undefined;

        const st = rjSt(P), dx = st.denKroku[x] || 0, budouci = [];
        Object.keys(P.sloty).forEach(k => {
            const z = (P.sloty[k] || {}).zem;
            if (z && z !== RJ_VLASTNI_ZEM && (k in st.denKroku) && st.denKroku[k] <= dx && budouci.indexOf(String(z)) < 0) budouci.push(String(z));
        });
        return (jde || rjJdeZZeme)(a, b, budouci.sort().join(',') || ',');
    }

    function rjZdrojSlotu(x) {
        const st = rjSt();
        if (st.pred[x]) return rjPlan.sloty[st.pred[x]].zem;
        const z = rjPlan.zdroje[st.zdroj(x)];
        return z ? z.zem : '';
    }

    async function rjNactiHrdiny(zeme) {
        const klic = zeme.join(',');
        rjHrdinoveZ = klic;
        rjHrdinove = null;
        rjHrdinoveKdy = Date.now();
        const out = await rjHrdinoveZemi(zeme);
        if (rjHrdinoveZ !== klic) return;
        rjHrdinove = out;
        if (rjPlan && rjSrovnejHrdinu(rjPlan)) rjUloz();
        if (rjKoren && !rjSbaleno()) rjPostav();
    }

    async function rjHrdinoveZemi(zeme) {
        const out = [];
        try {
            const ja = window.DarkElfUtils.MapAPI.getMe();
            for (const zem of zeme) {
                let ids = await window.DarkElfUtils.HeroAPI.getIds(zem);
                if (!ids || !ids.length) ids = await window.DarkElfUtils.HeroAPI.getIds(zem, true);
                for (const id of (ids || [])) {
                    const h = await nactiHrdinu(id);
                    if (h && jeMuj(h, (ja && ja.id) || '', (ja && ja.jmeno) || null) && !out.some(o => String(o.id) === String(h.id))) {
                        out.push(Object.assign({}, h, { zem: zem }));
                    }
                }
            }
        } catch (e) {
            console.warn('Rozjezd: hrdiny ve zdrojích ' + zeme.join(',') + ' zjistit nešlo:', e.message);
        }
        return out;
    }

    let rjRust = null;
    let rjRustNacita = false, rjRustChyba = 0;

    async function rjNactiRust() {

        if (rjRust || rjRustNacita || Date.now() - rjRustChyba < 60000) return;
        rjRustNacita = true;
        const rust = { zeme: {} };
        try {

            const zeme = await window.DarkElfUtils.AutoDomyAPI.fetch();
            if (!zeme) throw new Error('prázdná odpověď');
            Object.keys(zeme).forEach(id => {
                const z = zeme[id];
                rust.zeme[id] = { domu: z.domu, obyv: z.obyvatel, pribude: z.pribude };
            });
            rjRust = rust;
        } catch (e) {
            rjRustChyba = Date.now();
            console.warn('Rozjezd: auto_domy.asp se nenačetl, růst zatím bez sýpky a háje:', e.message);
        } finally {
            rjRustNacita = false;
        }
        if (rjKoren && rjRust) rjObnov();
    }

    function rjKola() {

        if (rjPlan.kolMin && rjPlan.kolNavrh != null) return Math.max(0, cislo(rjPlan.kolNavrh));
        const k = rjPlan.kol;
        if (k !== '' && k != null && !isNaN(parseInt(k, 10))) return Math.max(0, parseInt(k, 10));
        const zbyva = window.DarkElfUtils.RoundsAPI ? window.DarkElfUtils.RoundsAPI.get() : null;
        return zbyva != null && !isNaN(zbyva) ? Math.max(0, zbyva) : 0;
    }

    function rjKolaStrop() {
        const k = rjPlan.kol;
        if (k !== '' && k != null && !isNaN(parseInt(k, 10))) return Math.max(0, parseInt(k, 10));
        const zbyva = window.DarkElfUtils.RoundsAPI ? window.DarkElfUtils.RoundsAPI.get() : null;
        return zbyva != null && !isNaN(zbyva) ? Math.max(0, zbyva) : 0;
    }

    function rjRustDomova(priv, zem, po) {
        const G = window.DarkElfUtils.Growth;
        const rate = (parseInt(priv.b_porodnost, 10) || 100) / 100;
        const r = (rjRust && rjRust.zeme[String(zem)]) || null;
        const obyvTed = (r && r.obyv != null) ? r.obyv : cislo(priv.obyvatel);
        const domu = (r && r.domu > 0) ? r.domu : cislo(priv.domu);

        let sypka = false, haj = false;
        if (r && r.pribude != null && rate > 0) {
            const prir = bn => G.oneTurn(obyvTed, rate, bn >= 4, bn % 4 === 2);
            const shody = [0, 2, 4, 6].filter(bn => prir(bn) === r.pribude);
            const bonus = shody.length ? shody[0]
                : [0, 2, 4, 6].reduce((a, b) => Math.abs(prir(b) - r.pribude) < Math.abs(prir(a) - r.pribude) ? b : a);
            sypka = bonus >= 4;
            haj = bonus % 4 === 2;
        }

        const zk = (rjPlan.porodVidet && po) || {};
        const sypkaZk = !sypka && !!zk.s, hajZk = !haj && !!zk.h && rjJeEnt();
        const kol = rjKola();
        const obyvPo = G.project(obyvTed, rate, (sypka || sypkaZk) ? 1 : Infinity, haj || hajZk, kol);
        const vojsko = cislo(priv.doma_war1) + cislo(priv.doma_war2) + cislo(priv.doma_war3)
            + cislo(priv.venku_war1) + cislo(priv.venku_war2) + cislo(priv.venku_war3);
        const dokupRust = Math.max(0, obyvPo + vojsko - domu);
        return { obyvatel: obyvPo, domu: domu, dokupRust: dokupRust, obyvTed: obyvTed, kol: kol,
                 sypka: sypka, haj: haj, sypkaZk: sypkaZk, hajZk: hajZk, rate: rate,
                 rateZnama: !isNaN(parseInt(priv.b_porodnost, 10)),
                 zAutoDomu: !!(r && r.pribude != null) };
    }

    const rjPamet = (f) => {
        const m = {};
        return (x, dny) => { const k = x + '|' + dny; return k in m ? m[k] : (m[k] = f(x, dny)); };
    };

    function rjVstupy() {
        const M = window.DarkElfUtils.MapAPI;

        const hotove = rjHotove(rjPlan), odeslano = rjOdeslanoZdroju(rjPlan, hotove), leti = rjOdeslanoZdroju(rjPlan, hotove, true);
        const zdroje = (rjPlan.zdroje || []).map((z, zi) => {
            if (rjVlastni) {
                const lim = z.limit !== '' && z.limit != null && !isNaN(parseInt(z.limit, 10)) ? cislo(z.limit) : null;
                return { zem: z.zem, doma: (z.dom || [0, 0, 0]).map(cislo), priv: null, limitVerbu: lim,
                         verbZ: z.verbZ, st: z.st };
            }

            const priv = z.zem ? M.getPrivate(z.zem) : null;
            const lim = z.limit !== '' && z.limit != null && !isNaN(parseInt(z.limit, 10)) ? cislo(z.limit) : null;

            const venku = priv ? [cislo(priv.venku_war1), cislo(priv.venku_war2), cislo(priv.venku_war3)] : [0, 0, 0];
            const nezna = rjNezaporne(rjOdecti(leti[zi] || [0, 0, 0], venku));
            const doma = rjDomaZdroje(z).map((n, t) => {
                const rucne = (z.dom || [])[t] !== '' && (z.dom || [])[t] != null;
                return rucne ? n : Math.max(0, n - nezna[t]);
            });
            return { zem: z.zem, doma: doma, odeslano: odeslano[zi], leti: leti[zi] || [0, 0, 0],
                     priv: priv ? rjRustDomova(priv, z.zem, z.po) : null, limitVerbu: lim, verbZ: z.verbZ, st: z.st };
        });
        const silaVolby = (hrdina, rytir, postih, st) => ({
            heroAbs: hrdina ? cislo(rjPlan.heroAbs) : 0, heroPct: hrdina ? cislo(rjPlan.heroPct) : 0,
            knight: !!rytir, postih: !!postih,
            modlitebna: !!(st && st.m), katapult: !!(st && st.k), cesty: !!(st && st.c), arena: !!(st && st.a) });
        return {
            zdroje: zdroje,
            hotove: hotove,
            jde: rjDosahPamet(),
            naDoraz: rjNaDoraz(rjPlan),
            rezerva: window.DarkElfUtils.Growth.reserveForRace(rjRasaCz()),
            ceny: RJ_CENY[rjRasa()] || RJ_CENY.men,
            rozpocet: { zl: cislo(rjPlan.rozpocetZl), mana: cislo(rjPlan.rozpocetMana) },
            cenaDomu: (od, kolik) => window.DarkElfUtils.Growth.housePrice(od, kolik, rjData ? rjData.pocasi : 100),

            sila: (u, hrdina, rytir, postih, st) => spocitejUtok(u[0], u[1], u[2], silaVolby(hrdina, rytir, postih, st)),

            silaSouctu: (z, hrdina, rytir, postih, st) => window.DarkElfUtils.Utok.sila([z, 0, 0],
                Object.assign(silaVolby(hrdina, rytir, postih, st), { utoky: [1, 1, 1] })),
            obrana: rjObranaVojska(),

            zombieDoPlanu: false,

            zombie: rjRasa() === 'necromancers'
                ? (x, dny) => {
                    const s = rjPlan.sloty[x];
                    if (!s || !s.zem) return 0;
                    return Math.floor(0.1 * rjObrancu(rjZemSlotu(x), rjData ? rjData.den : null, dny, true));
                }
                : null,
            zombieMax: rjRasa() === 'necromancers'
                ? (x, dny) => {
                    const s = rjPlan.sloty[x];
                    if (!s || !s.zem) return 0;
                    return Math.floor(0.1 * rjObrancu(rjZemSlotu(x), rjData ? rjData.den : null, dny, false));
                }
                : null,

            puNa: rjPamet((x, dny) => {
                const s = rjPlan.sloty[x];
                if (!s || !s.zem) return null;
                if (s.pu !== '' && s.pu != null && !isNaN(parseInt(s.pu, 10))) {
                    return { pu: parseInt(s.pu, 10), presne: true, rucne: true };
                }
                return rjPotrebnyUtok(rjZemSlotu(x), rjData ? rjData.den : null, dny,
                    RJ_NARUST, RJ_OBYV_DEN);
            })
        };
    }

    const rjEsc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const rjTri = (a) => a ? a.join('·') : '—';

    function rjZbyvaVerbu(Z, i) {
        if (!Z || Z.maxVerb == null) return { zbyva: null, nej: null, utok: 0 };
        const zbyva = Z.maxVerb - Z.celkem;
        const smi = [0, 1, 2].filter(t => rjSmiVerb((rjPlan.zdroje || [])[i] || {}, t));
        const nej = smi.length ? smi.reduce((a, b) => (rjUtoky()[b] > rjUtoky()[a] ? b : a)) : null;
        const utok = zbyva > 0 && nej != null && rjUtoky()[nej] ? zbyva * rjUtoky()[nej] : 0;
        return { zbyva: zbyva, nej: nej, utok: utok };
    }

    const RJ_EXPORT_SIRKA = 26;

    function rjKrabicka(nazev, vpravo, radky) {
        const W = RJ_EXPORT_SIRKA;
        const orez = (t, n) => t.length <= n ? t : t.slice(0, Math.max(0, n - 1)) + '…';
        const pravo = vpravo ? ' ' + vpravo + ' ' : '';
        const levo = ' ' + orez(nazev, W - pravo.length - 1) + ' ';
        const out = ['┌' + levo + '─'.repeat(Math.max(0, W + 2 - levo.length - pravo.length)) + pravo + '┐'];
        radky.forEach(r => { out.push('│ ' + orez(r, W).padEnd(W) + ' │'); });
        out.push('└' + '─'.repeat(W + 2) + '┘');
        return out;
    }

    const RJ_KOSTRA = 'RJ1';
    const RJ_KOSTRA_STAV = { utok: 'u', presun: 'p', nic: 'n' };

    function rjOtiskMapy(ids) {
        const M = window.DarkElfUtils.MapAPI;
        let h = 0x811c9dc5;
        for (const id of ids) {
            const z = M.getCountry(id);
            if (!z) return null;
            const t = id + ':' + (z.zeme || '') + ';';
            for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
        }
        return (((h >>> 16) ^ (h & 0xffff)) >>> 0).toString(16).padStart(4, '0');
    }

    function rjIdKostry(zdroje, vetve) {
        const ids = [];
        const pridej = (id) => { if (id && id !== RJ_VLASTNI_ZEM && ids.indexOf(String(id)) < 0) ids.push(String(id)); };
        zdroje.forEach(pridej);
        vetve.forEach(b => b.forEach(k => pridej(k.zem)));
        return ids;
    }

    function rjKostra(P) {
        P = P || rjPlan;
        const st = rjSt(P), S = P.sloty;
        const vetve = P.vetve.map(b => {
            const kroky = [];

            for (let d = 0; d < st.dny; d++) {
                const s = S[b.kroky[d]];
                if (!s) break;
                kroky.push({ zem: s.zem || '', dal: rjDal(s), h: d === 0 && !!s.h, hz: d > 0 && !!s.hz });
                if (rjDal(s) !== 'utok') break;
            }
            return kroky;
        });
        const zdroje = P.zdroje.map(z => String(z.zem || ''));
        return [RJ_KOSTRA, 'm=' + (rjOtiskMapy(rjIdKostry(zdroje, vetve)) || '0000'), 'd=' + st.dny,
                'h=' + cislo(P.heroAbs) + '/' + cislo(P.heroPct), 'z=' + zdroje.join(',')]
            .concat(P.vetve.map((b, i) => (b.zdroj + 1) + ':' + vetve[i].map(k =>
                (k.zem === RJ_VLASTNI_ZEM ? '*' : (k.zem || '-')) + RJ_KOSTRA_STAV[k.dal] + (k.h ? 'H' : '') + (k.hz ? 'Z' : '')).join('>')))
            .join('|');
    }

    function rjRozeberKostru(text) {
        const casti = String(text || '').trim().split('|');
        if (casti[0] !== RJ_KOSTRA) throw new Error('Tohle není kostra rozjezdu (nebo je z jiné verze skriptu).');
        const k = { vetve: [] }, DAL = { u: 'utok', p: 'presun', n: 'nic' };
        casti.slice(1).forEach(c => {
            let m;
            if ((m = /^m=([0-9a-f]{4})$/.exec(c))) k.otisk = m[1];
            else if ((m = /^d=([123])$/.exec(c))) k.dny = +m[1];
            else if ((m = /^h=(\d+)\/(\d+)$/.exec(c))) { k.abs = +m[1]; k.pct = +m[2]; }
            else if ((m = /^z=([\d,]*)$/.exec(c))) k.zdroje = m[1].split(',');
            else if ((m = /^(\d+):(.*)$/.exec(c))) {
                k.vetve.push({ zdroj: +m[1] - 1, kroky: !m[2] ? [] : m[2].split('>').map(t => {
                    const n = /^(\d+|\*|-)([upn])(H?)(Z?)$/.exec(t);
                    if (!n) throw new Error('Kostra je poškozená (krok „' + t + '“).');
                    return { zem: n[1] === '*' ? RJ_VLASTNI_ZEM : n[1] === '-' ? '' : n[1], dal: DAL[n[2]], h: !!n[3], hz: !!n[4] };
                }) });
            } else throw new Error('Kostra je poškozená („' + c.slice(0, 20) + '“).');
        });
        if (!k.otisk || !k.dny || k.abs == null || !k.zdroje || !k.vetve.length) throw new Error('Kostra je neúplná.');
        if (k.vetve.some(b => b.zdroj < 0 || b.zdroj >= k.zdroje.length || b.kroky.length > k.dny)) {
            throw new Error('Kostra je poškozená (větev mimo zdroje nebo dny).');
        }
        return k;
    }

    async function rjPlanZKostry(text) {
        const k = rjRozeberKostru(text);
        if (rjOtiskMapy(rjIdKostry(k.zdroje, k.vetve.map(b => b.kroky))) !== k.otisk) {
            throw new Error('Tahle kostra je pro jinou mapu.');
        }
        let hrdina = '';
        if (!rjVlastni) {
            const moje = (rjData ? rjData.moje : []).map(z => String(z.id));
            if (k.zdroje.some(id => !id || moje.indexOf(String(id)) < 0)) {
                throw new Error('Země zdrojů nejsou tvoje — použij vlastní zadání ✎.');
            }
            if (k.abs || k.pct) {
                const h = (await rjHrdinoveZemi(k.zdroje)).find(x => cislo(x.utok) === k.abs && cislo(x.pctUtok) === k.pct);
                if (!h) throw new Error('Hrdina s těmihle parametry tu není — použij vlastní zadání ✎.');
                hrdina = String(h.id);
            }
        }
        const P = rjVychozi(), vzor = P.zdroje[0];
        P.zdroje = k.zdroje.map(id => Object.assign({}, vzor, { zem: id || '', dom: ['', '', ''], limit: '', jinam: false,
                                                              st: {}, po: {}, verbZ: (vzor.verbZ || RJ_VERB_VYCHOZI).slice() }));
        P.vetve = k.vetve.map(b => ({ zdroj: b.zdroj, kroky: [] }));
        P.sloty = {};
        P.rozdel = {};
        P.dny = k.dny;

        for (let d = 0; d < 3; d++) {
            k.vetve.forEach((b, i) => {
                const x = rjVolnyStitek(P), s = rjNovySlot(), krok = b.kroky[d];
                P.vetve[i].kroky.push(x);
                if (krok) { s.zem = krok.zem; s.dal = krok.dal; s.h = d === 0 && krok.h && !!krok.zem; s.hz = d > 0 && !!krok.hz; }
                P.sloty[x] = s;
            });
        }
        P.hrdina = hrdina;
        P.heroAbs = k.abs;
        P.heroPct = k.pct;
        P.den0 = rjHerniDen();
        P.navrhInfo = 'Kostra načtena — klikni Navrhni, dopočítá čísla';
        return P;
    }

    function rjDoSchranky(text, t, popisek) {
        const hotovo = (ok) => {
            t.textContent = ok ? 'zkopírováno ✓' : 'kopírování nešlo';
            setTimeout(() => { t.textContent = popisek; }, 2000);
        };
        const w = (rjOkno && rjOkno.ownerDocument && rjOkno.ownerDocument.defaultView) || window;
        const doc = w.document;
        const stare = () => {
            const ta = doc.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', '');
            ta.style.cssText = 'position:fixed; left:-9999px; top:0; opacity:0;';
            doc.body.appendChild(ta);
            ta.focus(); ta.select();
            let ok = false;
            try { ok = doc.execCommand('copy'); } catch (e) { }
            ta.remove();
            hotovo(ok);
        };
        if (w.navigator.clipboard && w.isSecureContext) w.navigator.clipboard.writeText(text).then(() => hotovo(true), stare);
        else stare();
    }

    function rjExport() {
        const P = rjPlan, vst = rjVstupy(), v = rjSpocti(P, vst), S = P.sloty, st = rjSt(P);
        const seZombie = rjSilaSeZombie(v, vst);
        const W = RJ_EXPORT_SIRKA, SIRKA_SLOUPCE = W + 4, nZ = P.zdroje.length;
        const tri = (a) => (a || [0, 0, 0]).join('·');

        const lp = (l, p) => l + ' '.repeat(Math.max(1, W - l.length - p.length)) + p;
        const potreba = (z) => z.pu ? z.pu.pu + (z.den && !z.pu.rucne ? '~' : '') : '?';
        const znacky = (z, s) => { const t = (z.hrdina ? 'H' : '') + (s && s.r ? 'R' : '') + (s && s.w ? 'P' : ''); return t ? ' ' + t : ''; };
        const sila = (z) => z.sila + (z.pu ? (z.ok ? ' ✓' : ' ✗') : '');
        const zombie = (z) => (z.zombie || z.zombieMax) ? '  +' + rjZombieRozsah(z) + ' zombie' : '';
        const jmenaZdroju = P.zdroje.map((z, i) => rjJmeno(z.zem) || ('zdroj ' + (i + 1)));

        const krabicka = (k) => {
            const z = v.sloty[k], s = S[k];
            const r = [lp('útok ' + tri(z.u) + znacky(z, s), sila(z)), 'padne ' + tri(z.padli) + zombie(z)];
            if (seZombie[k]) { const [a, b] = seZombie[k]; r.push('se zombie ' + (a === b ? a : a + '–' + b) + (b >= z.pu.pu ? (a >= z.pu.pu ? ' ✓' : ' (může)') : ' ✗')); }
            if (z.den === 0 && !rjNic(z.presun)) {

                const odjinud = Object.keys(z.presunZ || {});
                if (!odjinud.length || !rjNic(z.presunVl)) r.push('bokem ' + tri(z.presunVl || z.presun));
                odjinud.forEach(i => r.push('bokem ' + tri(z.presunZ[i]) + ' z ' + jmenaZdroju[i].slice(0, 10)));
            }
            if (z.den >= 1 && z.ok && st.dalsi[k]) r.push('přežije ' + tri(z.prezili));
            if (z.den >= 1 && z.ok && !rjNic(z.prisun)) r.push('+ přesun ' + tri(z.prisun));
            if (rjDal(rjPlan.sloty[k]) === 'nic' && st.dalsi[k]) r.push('dál neútočí, zůstane ' + tri(z.zbyde || z.zitra));
            return rjKrabicka(k + ' ' + rjJmenoSlotu(k), 'PÚ ' + potreba(z), r);
        };

        const radky = [];
        const hrdina = (rjHrdinove || []).find(h => String(h.id) === String(P.hrdina));
        const odkud = nZ === 1 ? (rjVlastni ? ' · ze země ' : ' · domov ') + jmenaZdroju[0]
            : (rjVlastni ? ' · ze zemí ' : ' · zdroje ') + jmenaZdroju.join(', ');
        radky.push('Rozjezd ' + rjNazevStruktury(P) + (rjData && rjData.den ? ' · den ' + rjData.den : '')
            + (rjVlastni ? ' · ✎ vlastní zadání · ' + rjRasaCz() : '') + odkud
            + (P.omezRytire ? ' · Budget DEky' : '') + (rjUspora(P) === 'zl' ? ' · Budget zlato' : rjUspora(P) === 'mana' ? ' · Budget mana' : '') + (P.maxVerb ? ' · Max verb' : ''));
        if (cislo(P.heroAbs) || cislo(P.heroPct)) {
            radky.push('hrdina ' + (hrdina ? (hrdina.jmeno || 'hrdina') + ' ' : '') + '(' + cislo(P.heroAbs) + ', +' + cislo(P.heroPct) + ' %)');
        }
        radky.push('');
        radky.push(' ' + RJ_DNY.slice(0, st.dny).map((n, i) => i < st.dny - 1 ? n.padEnd(SIRKA_SLOUPCE + (i ? 3 : 2)) : n).join(''));

        P.zdroje.forEach((zz, zi) => {
            const vetve = P.vetve.filter(b => b.zdroj === zi && v.sloty[b.kroky[0]]);
            if (!vetve.length) return;
            if (nZ > 1) radky.push(' ── ' + jmenaZdroju[zi] + ' ──');
            vetve.forEach(b => {
                const sloupce = [krabicka(b.kroky[0])];
                let konec = false;
                for (let dd = 1; dd < st.dny; dd++) {
                    const x = b.kroky[dd - 1], y = b.kroky[dd];
                    if (konec || !v.sloty[x]) { sloupce.push([]); konec = true; continue; }
                    if (S[x].dal === 'presun') {
                        const roz = (P.rozdel && P.rozdel[x]) || {};
                        const kam = (v.cile[dd] || []).filter(c => Array.isArray(roz[c]) && !rjNic(roz[c]))
                            .map(c => '  ' + c + ' ' + rjJmenoSlotu(c).slice(0, 14) + ' ' + tri(roz[c]));
                        sloupce.push(['', 'přeposílá ⇢'].concat(kam.length ? kam : ['  (nic)']));
                        konec = true;
                    } else if (v.sloty[y]) {
                        sloupce.push(krabicka(y));
                    } else { sloupce.push([]); konec = true; }
                }
                const vyska = Math.max(...sloupce.map(c => c.length));
                for (let i = 0; i < vyska; i++) {
                    const bunka = (c) => (c[i] || '').padEnd(SIRKA_SLOUPCE);

                    const sip = (c) => (i === 1 && c.length ? '─▶ ' : '   ');
                    radky.push(sloupce.map((c, ci) => (ci ? sip(c) : '') + bunka(c)).join('').replace(/\s+$/, ''));
                }
            });
        });

        const padli = Object.keys(v.sloty).reduce((a, k) => rjSecti(a, v.sloty[k].padli), [0, 0, 0]);
        const V = v.verb;
        radky.push('');
        const smiTxt = (i) => {
            const umi = [0, 1, 2].filter(t => rjSmiVerb(rjPlan.zdroje[i] || {}, t));
            return umi.length < 3 ? ', verbuje ' + (umi.length ? umi.map(t => t + 1).join('+') : 'nic') : '';
        };
        radky.push(' VERB DNES  ' + tri(V.verb) + ' = ' + V.zlato + ' zl + ' + V.mana + ' many'
            + (nZ === 1 && V.maxVerb != null ? '   (limit ' + V.maxVerb + ', z domova ' + tri(V.zDomova) + ')' : '')
            + (nZ === 1 ? smiTxt(0) : ''));
        if (nZ > 1) {
            V.zdroje.forEach((z, i) => {

                radky.push('   ' + jmenaZdroju[i] + ': ' + tri(z.verb)
                    + (z.maxVerb != null ? ' (limit ' + z.maxVerb + ')' : '') + ', ze země ' + tri(z.zDomova)
                    + smiTxt(i));
            });
        }
        V.zdroje.forEach((z, i) => {
            if (!z.domy) return;
            radky.push(' DOMY       ' + (nZ > 1 ? jmenaZdroju[i] + ': ' : '') + 'na ' + z.domy.vojaku + ' vojáků potřeba ' + z.domy.potreba
                + ', máš ' + z.domy.mas + (z.domy.dokup ? ' → +' + z.domy.dokup + ' = ' + z.domy.zlato + ' zl' : ' ✓'));
        });
        const usetreno = rjKolaStrop() - rjKola();
        radky.push('');
        radky.push(' ── CELKEM ──');
        radky.push(' kola       ' + rjKola() + (usetreno > 0 ? '   (ušetřeno ' + usetreno + ' z ' + rjKolaStrop() + ')' : ''));
        radky.push(' verb       ' + tri(V.verb) + ' = ' + V.zlato + ' zl' + (V.mana ? ' + ' + V.mana + ' many' : ''));
        if (V.domyZlato) radky.push(' domy       ' + V.zdroje.reduce((a, z) => a + (z.domy ? z.domy.dokup : 0), 0) + ' = ' + V.domyZlato + ' zl');
        radky.push(' zaplatíš   ' + (V.zlato + V.domyZlato) + ' zl' + (V.mana ? ' + ' + V.mana + ' many' : ''));
        if (V.stavbyZlato || V.stavbyMana) {
            radky.push(' stavby     ' + V.stavbyZlato + ' zl' + (V.stavbyMana ? ' + ' + V.stavbyMana + ' many' : '')
                + ' navíc   (cechy, útočné stavby, sýpka/háj na zkoušku; mimo rozpočet)');
        }
        radky.push(' ztráty     padne ' + tri(padli));
        radky.push(' stav       ' + (v.chyby.length ? '⚠ ' + v.chyby.length + ' chyb' : 'vychází ✓'));
        if (radky.some(r => /PÚ \d+~/.test(r))) {
            radky.push(' ~ odhad potřeby: nejhorší růst neutrálky (+' + RJ_NARUST + ' obrany a +' + RJ_OBYV_DEN + ' obyvatel za den)');
        }
        if (radky.some(r => / zombie/.test(r))) radky.push(' zombie = navíc, plán s nimi nepočítá');

        return '```\n' + radky.join('\n') + '\n```';
    }

    function rjSilaSeZombie(v, vst) {
        const out = {};
        if (!vst.zombie) return out;
        const nestaci = Object.keys(v.sloty).filter(x => v.sloty[x].den >= 1 && v.sloty[x].pu && !v.sloty[x].ok);
        if (!nestaci.length) return out;
        const vMin = rjSpocti(rjPlan, Object.assign({}, vst, { zombieDoPlanu: true }));
        const vMax = rjSpocti(rjPlan, Object.assign({}, vst, { zombieDoPlanu: true,
            zombie: (x, dny) => dny && vst.zombieMax ? vst.zombieMax(x, dny) : vst.zombie(x, dny) }));
        nestaci.forEach(x => {
            const a = vMin.sloty[x], b = vMax.sloty[x];
            if (a && b) out[x] = [a.sila, Math.max(a.sila, b.sila)];
        });
        return out;
    }

    function rjZombieRozsah(z) {
        const a = z.zombie || 0, b = Math.max(a, z.zombieMax || 0);
        return a === b ? String(a) : a + '–' + b;
    }

    function rjJmeno(id) {
        if (id === RJ_VLASTNI_ZEM) return 'vlastní PÚ';
        const z = id ? window.DarkElfUtils.MapAPI.getCountry(id) : null;
        return z ? (z.zeme || ('zem ' + id)) : '';
    }

    const RJ_VLASTNI_ZEM = 'vlastni';

    function rjZemSlotu(x) {
        const s = rjPlan.sloty[x];
        if (!s || !s.zem) return null;
        if (s.zem !== RJ_VLASTNI_ZEM) return window.DarkElfUtils.MapAPI.getCountry(s.zem);
        const pu = cislo(s.vPu);
        return pu ? { vlastni: true, id: RJ_VLASTNI_ZEM, zeme: 'vlastní PÚ ' + pu, min_utok: pu, bonus_obrana: cislo(s.vBonus) } : null;
    }

    function rjJmenoSlotu(x) {
        const z = rjZemSlotu(x);
        return z ? (z.zeme || ('zem ' + z.id)) : rjJmeno(rjPlan.sloty[x] && rjPlan.sloty[x].zem);
    }

    function rjVlastniPu(x) {
        const s = rjPlan.sloty[x];
        if (!s || s.zem !== RJ_VLASTNI_ZEM) return '';
        return `<div class="rj-r rj-vlevo"><span class="rj-l" title="Potřebný útok neutrálky DNES a její bonus obrany — další dny se z toho odhadnou">neutrálka</span>
            PÚ dnes <input class="rj-n rj-pu" data-k="sloty.${x}.vPu" value="${s.vPu ? cislo(s.vPu) : ''}" placeholder="?">
            bonus <input class="rj-n" data-k="sloty.${x}.vBonus" value="${cislo(s.vBonus) || ''}" placeholder="0"> %</div>`;
    }

    const RJ_CSS = `
        :host { all: initial; }
        .rj-telo { color: #ddd; font: 11px Arial, sans-serif; text-align: left; line-height: normal; container-type: inline-size; }
        @container (min-width: 1340px) {
            .rj-rozlozeni { display: grid; grid-template-columns: minmax(0, 1fr) 400px; grid-template-rows: auto 1fr;
                            grid-template-areas: "plan nast" "plan konec"; column-gap: 14px; align-items: start; }
            .rj-plan { grid-area: plan; }
            .rj-nastaveni { grid-area: nast; }
            .rj-konec { grid-area: konec; }
            .rj-konec .rj-chyby { margin-top: 0; }
            .rj-nastaveni .rj-nast { margin-bottom: 6px; }
        }
        div, span, b, label { box-sizing: border-box; float: none; }
        b { font-weight: bold; }
        .rj-hlavicka { display: flex; justify-content: space-between; align-items: center; color: #ffcc00; font-weight: bold;
            font-size: 13px; border-bottom: 1px solid #553311; padding-bottom: 4px; margin-bottom: 6px; }
        .rj-hlavicka { cursor: move; user-select: none; }
        .rj-okno-tl { display: flex; gap: 2px; align-items: center; margin-left: 8px; }
        .rj-btn { cursor: pointer; color: #bbb; min-width: 20px; text-align: center; border: 1px solid transparent;
                  border-radius: 2px; font-size: 13px; line-height: 16px; font-weight: normal; }
        .rj-btn.rj-btn-on { color: #ffcc00; border-color: #aa8800; }
        .rj-vlastni-t { color: #88ccff; font-size: 11px; font-weight: normal; margin-left: 6px; }
        .rj-rucne-t { color: #88ccff; font-size: 11px; font-weight: normal; margin-left: 4px; }
        input.rj-zem-in { width: 170px; font-size: 10px; background: rgba(0,0,0,0.5); color: #fff; border: 1px solid #555; padding: 0 2px; }
        .rj-btn:hover { border-color: #776633; color: #fff; background: rgba(255,255,255,0.06); }
        .rj-zavrit { color: #ff6666; font-size: 14px; }
        .rj-smaz { cursor: pointer; color: #995555; margin-left: auto; padding: 0 3px; font-weight: normal; }
        .rj-smaz:hover { color: #ff6666; }
        .rj-m-cesta { border-bottom: 1px solid #332211; padding: 3px 0; }
        .rj-m-zdroj { color: #ffcc00; font-weight: bold; margin-top: 6px; }
        .rj-m-verb { color: #ccc; font-weight: normal; }
        .rj-celkem { margin-top: 4px; padding-top: 3px; border-top: 1px solid #553; gap: 0 6px; }
        .rj-zdroj .rj-stavby { flex: 1 0 100%; display: flex; flex-wrap: wrap; gap: 4px 8px; margin: 2px 0 0 0; padding-left: 4px; }
        .rj-zdroj { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; color: #aaa;
                    border-top: 1px solid #553311; padding-top: 5px; margin-top: 2px; }
        .rj-m-info { color: #ccc; font-size: 10px; line-height: 1.5; margin-left: 14px; }
        .rj-nast { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: center; margin-bottom: 8px; color: #aaa; }
        .rj-mrizka { display: grid; grid-template-columns: minmax(0,1fr) 16px minmax(0,1fr) 16px minmax(0,0.75fr); gap: 6px 0; align-items: stretch; }
        .rj-sloupec { color: #ffcc00; font-weight: bold; text-align: center; padding-bottom: 2px; }
        .rj-sipka { color: #887755; display: flex; align-items: center; justify-content: center; font-size: 14px; }
        .rj-karta { border: 1px solid #554422; border-radius: 3px; background: rgba(0,0,0,0.3); padding: 4px 6px; line-height: 1.6; }
        .rj-siroke .rj-karta:not([data-karta$="p"]) { display: grid; grid-template-columns: max-content minmax(0, 1fr);
            column-gap: 12px; grid-auto-flow: row dense; align-content: start; }
        .rj-siroke .rj-karta > * { grid-column: 2; min-width: 0; }
        .rj-siroke .rj-karta > .rj-vlevo { grid-column: 1; flex-wrap: nowrap; white-space: nowrap; }
        .rj-siroke .rj-karta > :first-child, .rj-siroke .rj-karta > .rj-dopocet,
        .rj-siroke .rj-karta > .rj-cely { grid-column: 1 / -1; }
        .rj-siroke .rj-l { min-width: 50px; }
        .rj-dopocet:not(:has(.rj-req:not(:empty))) { display: none; }
        .rj-volitelne:not(:has([data-o]:not(:empty))) { display: none; }
        .rj-karta.rj-zle { border-color: #aa3333; }
        .rj-karta.rj-ok { border-color: #337733; }
        .rj-prazdna { border: 1px dashed #333; border-radius: 3px; color: #555; padding: 4px 6px; }
        .rj-r { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
        .rj-l { color: #999; min-width: 64px; }
        .rj-t3 { white-space: nowrap; margin-left: 6px; }
        .rj-uzka .rj-t3 { margin-left: 0; }
        .rj-odeslano { font-size: 10px; white-space: nowrap; }
        .rj-podrobnosti > summary { cursor: pointer; color: #ffcc00; font-weight: bold; }
        .rj-podrobnosti[open] > summary { margin-bottom: 2px; }
        .rj-zamek { cursor: pointer; }
        input.rj-n:disabled { color: #aaa; background: rgba(60,60,60,0.5); border-color: #444; }
        .rj-l-zdroj { max-width: 90px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        input.rj-n { width: 30px; font-size: 10px; background: rgba(0,0,0,0.5); color: #fff; border: 1px solid #555; text-align: center; padding: 0; }
        input.rj-pu { width: 38px; }
        select { font-size: 10px; background: #333; color: #ddd; border: 1px solid #555; max-width: 150px; }
        .rj-plus { cursor: pointer; color: #88ccff; border: 1px solid #446; border-radius: 3px; padding: 0 3px; }
        .rj-plus.rj-off { color: #555; border-color: #333; cursor: default; }
        .rj-tg { cursor: pointer; border: 1px solid #555; padding: 0 4px; color: #999; background: #333; }
        .rj-tg.rj-on { color: #ffcc00; border-color: #aa8800; font-weight: bold; }
        .rj-ik { height: 11px; vertical-align: -1px; }
        .rj-tg.rj-velke { font-size: 13px; padding: 2px 10px; }
        .rj-tg.rj-off { color: #555; border-color: #333; cursor: default; font-weight: normal; }
        .rj-tg.rj-stoji { color: #ffcc00; border-color: #aa8800; border-style: dashed; font-weight: bold; }
        .rj-porod { border: 1px dotted #555; padding: 0 4px; color: #bbb; cursor: default; }
        .rj-porod.rj-porod-vic { color: #66dd66; border-color: #338833; }
        .rj-porod.rj-porod-min { color: #ff7766; border-color: #883333; }
        .rj-ok-t { color: #7fdf7f; font-weight: bold; }
        .rj-pocita { display: inline-block; background: rgba(20,10,0,0.92); border: 1px solid #b8860b; border-radius: 4px;
                     color: #ffcc44; font: bold 11px sans-serif; padding: 1px 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.6); }
        .rj-pocita i { display: inline-block; font-style: normal; animation: rj-spin 1.2s linear infinite; }
        @keyframes rj-spin { to { transform: rotate(360deg); } }
        .rj-zamek input, .rj-zamek select, .rj-zamek .rj-tg, .rj-zamek .rj-req, .rj-zamek .rj-btn[data-vlastni],
        .rj-zamek [data-plus], .rj-zamek [data-smaz], .rj-zamek [data-smaz-zdroj], .rj-zamek [data-odemkni] { pointer-events: none; opacity: .5; }
        .rj-zamek .rj-tg[data-stop] { pointer-events: auto; opacity: 1; color: #ff9999; border-color: #aa4444; font-weight: bold; }
        .rj-zle-t { color: #ff6666; font-weight: bold; }
        .rj-pad { color: #ff9999; }
        .rj-sedy { color: #888; }
        .rj-souhrn { margin-top: 8px; border-top: 1px solid #553311; padding-top: 6px; line-height: 1.7; }
        .rj-chyby { color: #ff6666; margin-top: 6px; }
        .rj-dopocet { min-height: 12px; }
        .rj-req { display: inline-block; width: 30px; text-align: center; font-size: 9px; color: #ffaaaa; }
        .rj-req[data-pridej] { cursor: pointer; }
        .rj-req-ne { color: #886666; cursor: default; }
        .rj-req[data-pridej]:hover { color: #fff; }
        .rj-sbal { cursor: pointer; color: #ffcc00; margin-right: 4px; }
        .rj-stav { font-weight: normal; font-size: 11px; margin-left: 10px; }
    `;

    function rjTriVstupy(cesta, hodnoty, drzitele, zamceno) {
        return [0, 1, 2].map(i => {
            const v = (hodnoty || [])[i];
            const psano = (v === '' || v == null) ? '' : cislo(v);
            const ph = drzitele ? ` placeholder="${cislo(drzitele[i])}"` : '';
            return zamceno
                ? `<input class="rj-n" data-k="${cesta}.${i}" value="${psano}" disabled title="Odesláno — zamčeno (odemknout klikem na 🔒 v záhlaví karty)">`
                : `<input class="rj-n" data-k="${cesta}.${i}" value="${psano}"${ph} title="${i + 1}. stupeň">`;
        }).join('');
    }

    const rjDoplnky = { obrana: () => '', kreslitTl: () => '' };

    function rjVyberZeme(x) {
        const s = rjPlan.sloty[x];
        const zdroj = rjZdrojSlotu(x);
        const sousedi = rjSousedniNeutralky(zdroj);
        const opts = ['<option value="">— vyber —</option>'];
        let jeVSeznamu = false;

        const vPlanu = rjCileVPlanu(rjPlan);
        const jinde = (id) => (vPlanu.get(String(id)) || []).filter(y => y !== x);
        sousedi.forEach(n => {
            const sel = n.id === String(s.zem);
            if (sel) jeVSeznamu = true;
            const kdo = sel ? [] : jinde(n.id);
            opts.push(`<option value="${n.id}"${sel ? ' selected' : ''}${kdo.length ? ' disabled' : ''}>${rjEsc(n.jmeno)} · ${n.pu}${n.bonus ? ' (' + (n.bonus > 0 ? '+' : '') + n.bonus + ' %)' : ''}${kdo.length ? ' (v plánu: ' + kdo.join(', ') + ')' : ''}</option>`);
        });
        if (rjVlastni) {
            opts.push(`<option value="${RJ_VLASTNI_ZEM}"${s.zem === RJ_VLASTNI_ZEM ? ' selected' : ''}>✎ vlastní PÚ</option>`);
            if (s.zem === RJ_VLASTNI_ZEM) jeVSeznamu = true;
        }
        if (s.zem && !jeVSeznamu) {
            opts.push(`<option value="${rjEsc(s.zem)}" selected>${rjEsc(rjJmeno(s.zem))} (nesousedí)</option>`);
        }
        const tady = window.DarkElfUtils.MapAPI.getCountry(rjZemeTady());
        const neutralka = window.DarkElfUtils.NeutralAPI.jeNeutralka(tady);
        const tadyJinde = neutralka && String(tady.id) !== String(s.zem) ? jinde(tady.id) : [];
        const muze = neutralka && !tadyJinde.length;
        const plus = `<span class="rj-plus${muze ? '' : ' rj-off'}" data-plus="${x}" title="${muze
            ? 'Vložit sem zem, na které stojíš: ' + rjEsc(tady.zeme)
            : neutralka ? rjEsc(tady.zeme) + ' je už v plánu: ' + tadyJinde.join(', ') : 'Stojíš na zemi, která není neutrálka'}">⊕</span>`;
        return `<select data-zem="${x}" title="Sousední neutrálky ${zdroj ? 'země ' + rjEsc(rjJmeno(zdroj)) : '(nejdřív vyber, odkud se útočí)'}, od nejslabší">${opts.join('')}</select> ${plus}`;
    }

    function rjHlavicka() {
        const sb = rjSbaleno(), male = rjZaklad() === 'male';
        return `<div class="rj-hlavicka" title="Okno jde přesunout tažením za tuhle lištu"><span>Rozjezd ${rjEsc(rjNazevStruktury())}${rjVlastni ? ' <span class="rj-vlastni-t">✎ vlastní zadání</span>' : ''}<span class="rj-stav" data-o="stav"></span></span>
            <span class="rj-okno-tl">
                ${rjDoplnky.kreslitTl()}
                <span class="rj-btn${rjVlastni ? ' rj-btn-on' : ''}" data-vlastni title="${rjVlastni ? 'Zpátky na tvůj rozjezd' : 'Vlastní zadání — rozjezd pro někoho jiného: země, rasa, vojsko, limit verbu a hrdina ručně (má vlastní uložený plán)'}">✎</span>
                <span class="rj-btn" data-sbal title="${sb ? 'Obnovit okno' : 'Sbalit do lišty'}">${sb ? '▢' : '—'}</span>
                ${sb ? '' : `<span class="rj-btn" data-male title="${male ? 'Velké okno' : 'Malé okno na výšku — jen země a jednotky'}">${male ? '□' : '❐'}</span>`}
                <span class="rj-btn rj-zavrit" title="Zavřít (Esc)">✕</span>
            </span></div>`;
    }

    function rjSmazTl(x) {
        const st = rjSt(), d = st.denKroku[x];
        if (d !== 0 && !rjPlan.sloty[x].zem) return '';
        const titul = d === 0 ? 'Smazat útok ' + x + ' (celý řádek)' : 'Smazat ' + x + (st.dalsi[x] ? ' (i navazující)' : '');
        return `<span class="rj-smaz" data-smaz="${x}" title="${titul}">✕</span>`;
    }

    function rjSmazSlot(x) {
        const P = rjPlan, st = rjSt(P), d = st.denKroku[x], b = P.vetve[st.vetev[x]];
        if (!b) return;
        const retez = d === 0 ? b.kroky.slice() : b.kroky.slice(d);
        if (d === 0) {
            P.vetve.splice(st.vetev[x], 1);
            retez.forEach(k => { delete P.sloty[k]; });
        } else {
            retez.forEach(k => { P.sloty[k] = rjNovySlot(); });
        }
        retez.forEach(k => { delete P.rozdel[k]; });
        Object.keys(P.rozdel).forEach(k => retez.forEach(y => { if (P.rozdel[k]) delete P.rozdel[k][y]; }));
        P.navrhInfo = '';
    }

    function rjPridejVetev(zi) {
        const P = rjPlan;
        if (P.vetve.length >= rjMaxVetvi(P.dny)) return;
        const b = { zdroj: zi, kroky: [] };
        const kam = P.vetve.reduce((k, v, i) => v.zdroj <= zi ? i : k, -1);
        P.vetve.splice(kam + 1, 0, b);
        for (let d = 0; d < 3; d++) { const x = rjVolnyStitek(P); b.kroky.push(x); P.sloty[x] = rjNovySlot(); }
        P.navrhInfo = '';
        return b;
    }

    function rjSmazZdroj(zi) {
        const P = rjPlan;
        if (P.zdroje.length < 2) return;
        P.vetve.filter(b => b.zdroj === zi).forEach(b => rjSmazSlot(b.kroky[0]));
        P.zdroje.splice(zi, 1);
        P.vetve.forEach(b => { if (b.zdroj > zi) b.zdroj--; });
        Object.keys(P.sloty).forEach(x => { if (Array.isArray(P.sloty[x].pj)) P.sloty[x].pj.splice(zi, 1); });
        P.navrhInfo = '';
    }

    const rjJmenoZdroje = (zi) => rjJmeno((rjPlan.zdroje[zi] || {}).zem) || ('zdroj ' + (zi + 1));

    function rjRucniZdroj(z) {
        const limit = z.limit !== '' && z.limit != null;
        return limit || (z.dom || []).some(v => v !== '' && v != null);
    }

    function rjDomaZdroje(z) {
        const mapa = posadkaZeme(z.zem) || [0, 0, 0];
        return [0, 1, 2].map(i => {
            const v = (z.dom || [])[i];
            return (v === '' || v == null) ? cislo(mapa[i]) : cislo(v);
        });
    }

    const rjPrepinac = (cesta, popisek, zapnuto, zamceno, titulek) =>
        `<span class="rj-tg${zapnuto ? ' rj-on' : ''}${zamceno ? ' rj-off' : ''}" data-tg="${cesta}" title="${rjEsc(titulek)}">${popisek}</span>`;

    function rjPorodRadek(zi, pv, po) {
        if (!pv) return '<span class="rj-sedy">porodnost: k té zemi nejsou data z mapy</span>';
        const pct = Math.round(pv.rate * 100);
        const barva = !pv.rateZnama ? '' : pct > 100 ? ' rj-porod-vic' : pct < 100 ? ' rj-porod-min' : '';
        const info = `<span class="rj-porod${barva}" title="${pv.rateZnama
            ? 'Porodnost země podle kouzel: 100 % běžně, 200 % Spokojenost, 50 % Nespokojenost (minimum). Násobí přírůstek obyvatel, a tím verb max. Jen pro informaci, neklikne se.'
            : 'Porodnost té země mapa neuvádí, počítá se 100 %.'}">porodnost ${pct} %${pv.rateZnama ? '' : '?'}</span>`;
        const tl = (b, stoji, zk) => {
            const cena = b.zl + ' zl' + (b.mana ? ' + ' + b.mana + ' many' : '');
            if (stoji) {
                return `<span class="rj-tg rj-on rj-off rj-stoji" data-po="${zi}.${b.k}" title="${rjEsc(b.cz + ' v zemi stojí (poznáno z přírůstku v auto_domy) — počítá se vždy, vypnout nejde.')}">${rjEsc(b.cz)} ✓</span>`;
            }
            if (b.k === 'h' && !rjJeEnt()) {
                return `<span class="rj-tg rj-off" data-po="${zi}.${b.k}" title="${rjEsc('Magický háj můžou stavět jen Enti, používat všichni. Počítá se jen ten, který v zemi už stojí — ten se tu rozsvítí sám.' + (pv.zAutoDomu ? '' : ' (auto_domy se zatím nenačetl.)'))}">${rjEsc(b.cz)}</span>`;
            }
            return `<span class="rj-tg${zk ? ' rj-on' : ''}" data-po="${zi}.${b.k}" title="${rjEsc(b.cz + ' na zkoušku: ' + b.co + ' od 1. kola, jako by stála hned. Cena ' + cena + ' jde jen do řádku Stavby, rozpočet neomezuje.' + (pv.zAutoDomu ? '' : ' Pozor: auto_domy se zatím nenačetl, takže nevím, jestli už nestojí.'))}">${rjEsc(b.cz)}</span>`;
        };
        return info + tl(RJ_POROD[0], pv.sypka, !!po.s) + tl(RJ_POROD[1], pv.haj, !!po.h);
    }

    function rjZdrojRadek(zi) {
        const P = rjPlan, z = P.zdroje[zi], M = window.DarkElfUtils.MapAPI;
        const smaz = P.zdroje.length > 1 ? `<span class="rj-smaz" data-smaz-zdroj="${zi}" title="Odebrat zdroj i s jeho útoky">✕</span>` : '';
        const pridat = P.vetve.length < rjMaxVetvi(P.dny)
            ? `<span class="rj-tg" data-pridat-vetev="${zi}" title="Další útok dnes z této země (nový řádek)">+ útok</span>` : '';

        const smiVerb = `<span title="Které stupně se v té zemi verbují. Dvojky chtějí v zemi Cech války, trojky Cech magie — jinde je naverbovat nejde; odškrtnout jde i stupeň, který zem umí, ale verbovat ho tam nechceš. Hlavní útočná jednotka = zaškrtnutá dvojka/trojka s vyšším útokem, jedničky dorovnají zbytek limitu a rozpočtu (snižují ztráty).">verbovat ${[0, 1, 2].map(t => `<label><input type="checkbox" data-zvz="${zi}.${t}"${rjSmiVerb(z, t) ? ' checked' : ''}>${t + 1}</label>`).join('')}</span>`;

        const stavby = P.stavbyVidet
            ? `<div class="rj-r rj-cely rj-stavby">${RJ_STAVBY.map(b =>
                `<span class="rj-tg${(z.st || {})[b.k] ? ' rj-on' : ''}" data-st="${zi}.${b.k}" title="${rjEsc(b.cz + ': ' + b.co + ', ' + b.zl + ' zl' + (b.mana ? ' + ' + b.mana + ' many' : ''))}">${rjEsc(b.cz)}</span>`).join('')}</div>`
            : '';

        const porod = P.porodVidet && !rjVlastni ? `<div class="rj-r rj-cely rj-stavby" data-o="z${zi}.porod"></div>` : '';
        const jinam = P.zdroje.length > 1 ? `<label title="Smí tahle země posílat přesun bokem i do útoků ostatních zdrojů? (Jen když k nim vede cesta — soused nebo volný průchod.) Navrhni pak vyrovnává vojsko mezi zeměmi — na domy se počítá všechno, co v zemi je, doma i naverbované."><input type="checkbox" data-c="zdroje.${zi}.jinam"${z.jinam ? ' checked' : ''}> přesun i jinam</label>` : '';
        if (rjVlastni) {
            const tady = z.zem ? M.getCountry(z.zem) : null;
            return `<div class="rj-zdroj"><b style="color:#ffcc00;">Zdroj ${zi + 1}</b>
                <input class="rj-zem-in" list="rj-seznam-zemi" data-vlastni-zem="${zi}" value="${tady ? rjEsc((tady.zeme || ('zem ' + tady.id)) + ' #' + tady.id) : ''}" placeholder="jméno země…"
                    title="Zem, ze které se útočí — začni psát jméno, nabídnou se všechny země na mapě">
                <span title="Vojsko doma v té zemi (1. / 2. / 3. stupeň)">vojsko doma ${rjTriVstupy('zdroje.' + zi + '.dom', z.dom)}</span>
                <span title="Kolik smí dnes v té zemi nejvíc naverbovat (limit verbu)">verb max <input class="rj-n" data-k="zdroje.${zi}.limit" value="${z.limit === '' || z.limit == null ? '' : cislo(z.limit)}" placeholder="?"></span>
                ${smiVerb}${jinam}${pridat}${smaz}${stavby}</div>`;
        }
        const zeme = (rjData ? rjData.moje : []).map(m =>
            `<option value="${m.id}"${m.id === String(z.zem) ? ' selected' : ''}>${rjEsc(m.jmeno)}</option>`).join('');

        const mapaDoma = posadkaZeme(z.zem) || [0, 0, 0];
        const znacka = ` <span class="rj-rucne-t" data-o="z${zi}.rucne" title="Vojsko doma nebo verb max máš přepsané ručně — vymaž políčko a vrátí se hodnota z mapy"></span>`;
        return `<div class="rj-zdroj"><b style="color:#ffcc00;">Zdroj ${zi + 1}</b>${znacka}
            <select data-zdroj="${zi}" title="Tvoje zem, ze které se dnes útočí">${zeme || '<option value="">(žádná zem)</option>'}</select>
            <span title="Vojsko doma (1. / 2. / 3. stupeň). Prázdné = z mapy, vyplněné přebíjí — třeba když už máš vojsko venku v útoku.">vojsko doma ${rjTriVstupy('zdroje.' + zi + '.dom', z.dom, mapaDoma)}</span>
            <span title="Kolik smí dnes v té zemi nejvíc naverbovat. Prázdné = spočítá se z obyvatel a domů, vyplněné přebíjí.">verb max <input class="rj-n" data-k="zdroje.${zi}.limit" value="${z.limit === '' || z.limit == null ? '' : cislo(z.limit)}" placeholder="?"> <b data-o="z${zi}.max"></b></span>
            ${smiVerb}${jinam}${pridat}${smaz}${stavby}${porod}</div>`;
    }

    function rjPostavMale(hlavicka) {
        const P = rjPlan, st = rjSt(P);
        const radek = (x, odsazeni) => `<div style="padding-left:${odsazeni * 14}px;">
                <div class="rj-r">${odsazeni ? '<span class="rj-sedy">↳</span>' : ''}<b style="color:#ffcc00;">${x}</b> ${rjVyberZeme(x)} <span class="rj-odeslano" data-o="${x}.odeslano"></span>${rjSmazTl(x)}</div>
                ${rjVlastniPu(x)}
                ${P.sloty[x].zem ? `<div class="rj-m-info" data-o="m.${x}"></div>` : ''}</div>`;
        let h = '';
        P.zdroje.forEach((z, zi) => {

            if (P.zdroje.length > 1) h += `<div class="rj-m-zdroj">${rjEsc(rjJmenoZdroje(zi))}<span class="rj-m-verb" data-o="m.z${zi}.verb"></span></div>`;

            if (P.zdroje.length > 1 && z.jinam) h += `<div class="rj-m-info" data-o="m.z${zi}.jinam"></div>`;
            P.vetve.forEach(b => {
                if (b.zdroj !== zi) return;
                h += '<div class="rj-m-cesta">' + radek(b.kroky[0], 0);
                for (let d = 1; d < st.dny; d++) {
                    const x = b.kroky[d - 1], y = b.kroky[d];
                    if (!P.sloty[x].zem || !rjUtociDal(P.sloty[x])) break;
                    h += radek(y, d);
                    if (!P.sloty[y].zem) break;
                }
                h += '</div>';
            });
        });
        rjKoren.querySelector('.rj-telo').innerHTML = hlavicka + `<div class="rj-male">${h}</div>
            <div class="rj-nast" style="margin:6px 0 0;"><span class="rj-tg rj-on" data-navrhni title="Spočítá útoky dnes, přesuny bokem a přeposílky tak, aby všechny útoky prošly.">Navrhni</span>
                <span data-o="navrh"></span></div>
            <div class="rj-chyby" data-o="chyby"></div>`;
        rjObnov();
    }

    function rjDalTl(x) {
        const s = rjPlan.sloty[x];
        return `<div class="rj-r rj-vlevo"><span class="rj-l">dál</span>
            <span class="rj-tg${rjDal(s) === 'utok' ? ' rj-on' : ''}" data-dal="${x}:utok" title="${x} další den útočí dál celým vojskem">útočí</span>
            <span class="rj-tg${rjDal(s) === 'nic' ? ' rj-on' : ''}" data-dal="${x}:nic" title="${x} se dobude a vojsko v ní zůstane — další den se z ní nikam neútočí ani nepřeposílá">zůstane</span>
            <span class="rj-tg${rjDal(s) === 'presun' ? ' rj-on' : ''}" data-dal="${x}:presun" title="${x} jen přepošle vojsko do zemí, na které další den útočí ostatní (kteréhokoli zdroje)">přeposílá</span></div>`;
    }

    function rjPresunZdroje(zi, st) {
        const P = rjPlan;
        const cile = st.den[0].filter(y => P.sloty[y] && P.sloty[y].zem && st.zdroj(y) !== zi);
        const radky = cile.length ? cile.map(y => {
            const pj = P.sloty[y].pj || [], zam = !!(rjHotoveTed[y] && rjHotoveTed[y].pj[zi]);
            const v = rjJinamJak(P, st, y, zi);
            const stret = rjStret(P, y);
            const c = stret ? { znacka: ' <span class="rj-sedy">Střet!</span>', popis: 'Na ' + (rjJmenoSlotu(y) || y) + ' útočí i někdo jiný — přesun by při prohře zůstal jemu.' }
                : rjPopisCesty(v, rjJmenoZdroje(zi), rjJmenoSlotu(y) || y);
            const popis = c.popis || `Přesun bokem z ${rjEsc(rjJmenoZdroje(zi))} do útoku ${y} — totéž jako řádek „+ z ${rjEsc(rjJmenoZdroje(zi))}“ v kartě ${y}`;
            return `<div class="rj-r rj-cely"><span class="rj-l rj-l-zdroj${rjDojde(v) && !stret ? '' : ' rj-sedy'}" title="${rjEsc(popis)}">→ ${y} ${rjEsc(rjJmenoSlotu(y))}${c.znacka}</span>${rjTriVstupy('sloty.' + y + '.pj.' + zi, Array.isArray(pj[zi]) ? pj[zi] : [0, 0, 0], null, zam || !rjDojde(v) || stret)}</div>`;
        }).join('') : '<div class="rj-sedy rj-cely">Ostatní zdroje dnes zatím neútočí — není kam poslat.</div>';
        return `<div class="rj-r rj-cely"><span class="rj-sedy">bez útoku — přesun do útoků ostatních zdrojů:</span></div>${radky}
            <div class="rj-r rj-cely"><span class="rj-l">doma</span><span data-o="z${zi}.posila"></span></div>`;
    }

    function rjKartaDen0(x) {
        const P = rjPlan, s = P.sloty[x], st = rjSt(P), nZ = P.zdroje.length;
        const zi = st.zdroj(x);
        const prvniPrazdny = st.den[0].find(y => st.zdroj(y) === zi && !P.sloty[y].zem);
        const jenPosila = !s.zem && nZ > 1 && P.zdroje[zi] && P.zdroje[zi].jinam && prvniPrazdny === x;

        const pj = s.pj || [];
        const H = rjHotoveTed[x] || { pj: {} };

        const odjinud = rjJinam(P, st, x).map(i => {
            const v = rjJinamJak(P, st, x, i);
            const c = rjPopisCesty(v, rjJmenoZdroje(i), rjJmenoSlotu(x) || x);
            const popis = c.popis || `Přesun bokem ze zdroje ${rjEsc(rjJmenoZdroje(i))} (má zaškrtnuté „přesun i jinam“)`;
            return `<div class="rj-r rj-vlevo"><span class="rj-l rj-l-zdroj${rjDojde(v) && !s.stret ? '' : ' rj-sedy'}" title="${rjEsc(popis)}">+ z ${rjEsc(rjJmenoZdroje(i))}${c.znacka}</span>${rjTriVstupy('sloty.' + x + '.pj.' + i, Array.isArray(pj[i]) ? pj[i] : [0, 0, 0], null, !!H.pj[i] || !rjDojde(v) || s.stret)}</div>`;
        }).join('');
        return `<div class="rj-karta" data-karta="${x}">
            <div class="rj-r"><b style="color:#ffcc00;">${x}</b> ${rjVyberZeme(x)} <span class="rj-odeslano" data-o="${x}.odeslano"></span>${rjSmazTl(x)}</div>
            ${rjVlastniPu(x)}
            ${!s.zem ? (jenPosila ? rjPresunZdroje(zi, st) : '') : `
            <div class="rj-r"><span class="rj-l">potřeba</span><b data-o="${x}.pu"></b>
                <input class="rj-n rj-pu" data-k="sloty.${x}.pu" value="${rjEsc(s.pu)}" placeholder="ručně" title="Skutečný potřebný útok, když ho znáš — přebije odhad"></div>
            <div class="rj-r rj-vlevo"><span class="rj-l">útok</span>${rjTriVstupy('sloty.' + x + '.u', s.u, null, H.u)}
                ${(() => {

                    if (rjHrdinaJinde(P, st, x)) return '';
                    return rjPrepinac('sloty.' + x + '.h', 'H', s.h, H.u,
                        'Hrdina jde s tímhle útokem — a pokračuje s ním i další dny, dokud u dalšího útoku H nevypneš');
                })()}
                ${rjPrepinac('sloty.' + x + '.r', 'R', s.r, H.u, 'Rytíř ×1,1')}
                ${rjPrepinac('sloty.' + x + '.w', 'P', s.w, H.u, 'Útok BEZ vyhlášení války: síla útoku −30 %. Hodí se, když na dobyté zemi chceš hned volný průchod — s válkou by se smlouva dala uzavřít až po přepočtu.')}
                ${rjPrepinac('sloty.' + x + '.maxv', 'max', s.maxv, H.u, 'Verbuj v téhle zemi na doraz a přebytek nacpi do téhle větve, ať je na jejím konci co největší armáda. Když je max na víc větvích, přebytek se mezi ně rozdělí. Šetření verbu se na tu zem nevztahuje; krotí se to počtem kol do verbu.')}</div>
            <div class="rj-r rj-dopocet"><span class="rj-l"></span><span class="rj-req" data-o="${x}.req0"></span><span class="rj-req" data-o="${x}.req1"></span><span class="rj-req" data-o="${x}.req2"></span></div>
            <div class="rj-r"><span class="rj-l">síla</span><span data-o="${x}.sila"></span> <span class="rj-pad" data-o="${x}.padli"></span></div>
            ${rjDoplnky.obrana(x, false, rjPolickoTrojek(x))}
            <div class="rj-r rj-vlevo"><span class="rj-l" title="Přesun bokem — boje se neúčastní, zítra je v ${x} celý">+ přesun</span>${rjTriVstupy('sloty.' + x + '.p', s.p, null, H.p || s.stret)}
                ${rjPrepinac('sloty.' + x + '.stret', 'Střet!', s.stret, H.p, 'Střet! Na tu zem útočí i někdo jiný, takže se do ní nic nepošle přesunem: přesun dorazí až po vyhodnocení boje, a když zem získá soupeř, armáda zůstane jemu. Útokem posílej, ten se v nejhorším vrátí.')}</div>${odjinud}
            ${st.dny > 1 ? `<div class="rj-r"><span class="rj-l">zítra v ${x}</span><b data-o="${x}.zitra"></b></div>${rjDalTl(x)}` : ''}`}
        </div>`;
    }

    function rjKartaZustane(x) {
        return `<div class="rj-karta" data-karta="${x}z">
            <div><b style="color:#ffcc00;">${x}</b> dál neútočí <span class="rj-sedy">(vojsko zůstane v zemi)</span></div>
            <div class="rj-r"><span class="rj-l">zůstane v ${x}</span><b data-o="${x}.zbyde"></b></div>
            ${rjDoplnky.obrana(x, true)}
        </div>`;
    }

    function rjKartaPresun(x, cile, d) {
        const roz = rjPlan.rozdel[x] || {};
        const radky = cile.length
            ? cile.map(y => {
                const v = rjJdeZKroku(rjPlan, x, y);
                const stret = rjStret(rjPlan, y);
                const c = stret ? { znacka: ' <span class="rj-sedy">Střet!</span>', popis: 'Na ' + (rjJmenoSlotu(y) || y) + ' útočí i někdo jiný — přeposlané vojsko by při prohře zůstalo jemu.' }
                    : rjPopisCesty(v, rjJmenoSlotu(x) || x, rjJmenoSlotu(y) || y);
                return `<div class="rj-r"><span class="rj-l${rjDojde(v) && !stret ? '' : ' rj-sedy'}"${c.popis ? ` title="${rjEsc(c.popis)}"` : ''}>→ ${y} ${rjEsc(rjJmenoSlotu(y))}${c.znacka}</span>${rjTriVstupy('rozdel.' + x + '.' + y, roz[y], null, !rjDojde(v) || stret)}</div>`;
              }).join('')
            : `<div class="rj-sedy">${RJ_DNY[d].charAt(0) + RJ_DNY[d].slice(1).toLowerCase()} zatím nikdo neútočí — není kam přeposlat.</div>`;
        return `<div class="rj-karta" data-karta="${x}p">
            <div><b style="color:#ffcc00;">${x}</b> přeposílá <span class="rj-sedy">(v ${x} bude <span data-o="${x}.zitra"></span>)</span></div>
            ${radky}
            <div class="rj-r"><span class="rj-l">zbyde v ${x}</span><b data-o="${x}.zbyde"></b></div>
        </div>`;
    }

    function rjKartaDalsi(y, d) {
        const st = rjSt(), x = st.pred[y], s = rjPlan.sloty[y];

        const kroky = rjHrdinaKroky(rjPlan, st);
        const hrdina = kroky.indexOf(x) > -1 && rjUtociDal(rjPlan.sloty[x])
            ? rjPrepinac('sloty.' + y + '.hz', 'H', !s.hz, false, s.hz
                ? 'Hrdina zůstane v ' + x + ' ' + (rjJmenoSlotu(x) || '') + ' a dál neútočí — klikni, ať jde s útokem'
                : 'Hrdina jde dál s útokem — klikni, ať zůstane v ' + x + ' ' + (rjJmenoSlotu(x) || '') + ' (třeba na přesun na jinou frontu)') + ' '
            : '';
        const rytir = hrdina + rjPrepinac('sloty.' + y + '.r', 'R', s.r, false, 'Rytíř ×1,1')
            + rjPrepinac('sloty.' + y + '.w', 'P', s.w, false, 'Útok BEZ vyhlášení války: síla útoku −30 %.');
        return `<div class="rj-karta" data-karta="${y}">
            <div class="rj-r"><b style="color:#ffcc00;">${y}</b> ${rjVyberZeme(y)} <span class="rj-sedy">z ${x}</span> <span class="rj-odeslano" data-o="${y}.odeslano"></span>${rjSmazTl(y)}</div>
            ${rjVlastniPu(y)}
            ${d >= 2 ? `<div class="rj-r rj-cely"><span class="rj-l">v ${x} bude</span><b data-o="${x}.zitra"></b> <span class="rj-sedy" data-o="${x}.prisunTxt"></span></div>` : ''}
            ${!s.zem ? (d >= 2 ? '' : `<div class="rj-sedy">v ${x} bude <span data-o="${x}.zitra"></span></div>`)
                + `<div class="rj-r"><span class="rj-l">síla útoku</span><b data-o="${x}.silaDalsi"></b> ${rytir}</div>` : `
            <div class="rj-r"><span class="rj-l">potřeba</span><b data-o="${y}.pu"></b>
                <input class="rj-n rj-pu" data-k="sloty.${y}.pu" value="${rjEsc(s.pu)}" placeholder="ručně" title="Skutečný potřebný útok — přebije odhad"></div>
            <div class="rj-r rj-vlevo"><span class="rj-l" title="Útočí celé vojsko, které v ${x} bude">útok (vše z ${x})</span>${d === 1 ? `<b data-o="${y}.u"></b>` : ''}
                ${rytir}</div>
            <div class="rj-r rj-dopocet"><span class="rj-l"></span><span class="rj-req" data-o="${y}.req0"></span><span class="rj-req" data-o="${y}.req1"></span><span class="rj-req" data-o="${y}.req2"></span></div>
            <div class="rj-r"><span class="rj-l">síla</span><span data-o="${y}.sila"></span> <span class="rj-pad" data-o="${y}.padli"></span></div>
            ${rjDoplnky.obrana(y)}
            <div class="rj-r rj-volitelne"><span class="rj-l"></span><span data-o="${y}.seZombie"></span></div>
            ${st.dalsi[y] ? `<div class="rj-r"><span class="rj-l" title="Kdo útok přežije (a zombie z pobitých). Přeposlané vojsko dorazí navíc — viz další den.">přežije</span><b data-o="${y}.prezili"></b></div>${rjDalTl(y)}`
                : `<div class="rj-r"><span class="rj-l" title="Vojsko přeposlané z jiné země — dorazí po dobytí">+ přesun</span><b data-o="${y}.prisun"></b>
                    ${rjPrepinac('sloty.' + y + '.stret', 'Střet!', s.stret, false, 'Střet! Na tu zem útočí i někdo jiný, takže se do ní nic nepošle přesunem: přesun dorazí až po vyhodnocení boje, a když zem získá soupeř, armáda zůstane jemu. Útokem posílej, ten se v nejhorším vrátí.')}</div>`}`}
        </div>`;
    }

    function rjRadekVetve(b, st, cile) {
        const S = rjPlan.sloty;
        let h = rjKartaDen0(b.kroky[0]);
        let konec = !S[b.kroky[0]].zem;
        for (let d = 1; d < st.dny; d++) {
            const x = b.kroky[d - 1], y = b.kroky[d];
            let bunka;
            if (konec) bunka = d === 1 ? '<div class="rj-prazdna">—</div>' : '<div class="rj-prazdna"></div>';
            else if (rjDal(S[x]) === 'presun') { bunka = rjKartaPresun(x, cile[d] || [], d); konec = true; }
            else if (rjDal(S[x]) === 'nic') { bunka = rjKartaZustane(x); konec = true; }
            else { bunka = rjKartaDalsi(y, d); if (!S[y].zem) konec = true; }
            h += '<div class="rj-sipka">▶</div>' + bunka;
        }
        return h;
    }

    function rjRadekVlastni(ovladani) {
        const P = rjPlan;
        const mapa = window.DarkElfUtils.Cache.get('api', 'map_json');
        const zeme = (mapa && mapa.zeme) || [];
        const rasy = [];
        for (let i = 0; i <= 10; i++) { const r = window.DarkElfUtils.Races[i]; if (r && UnitStats[r.key]) rasy.push(r); }
        return `<div class="rj-nast">
                <datalist id="rj-seznam-zemi">${zeme.map(z => `<option value="${rjEsc((z.zeme || ('zem ' + z.id)) + ' #' + z.id)}">${rjEsc(z.hrac || 'neutrálka')}</option>`).join('')}</datalist>
                <span>rasa <select data-rasa>${rasy.map(r => `<option value="${r.key}"${r.key === rjRasa() ? ' selected' : ''}>${rjEsc(r.cz)}</option>`).join('')}</select></span>
                <span title="Hrdina, který jde s útokem označeným H — útok a % ručně">hrdina útok <input class="rj-n" data-k="heroAbs" value="${cislo(P.heroAbs)}"> + <input class="rj-n" data-k="heroPct" value="${cislo(P.heroPct)}"> %</span>
                ${ovladani || ''}
            </div>`;
    }

    function rjRadekStruktury() {
        const P = rjPlan, nazev = rjNazevStruktury(P), st = rjSt(P);
        const ulozene = rjUlozeneStruktury();
        let vybrana = false;
        const moznost = (hodnota, t, popis) => {
            const sel = !vybrana && t.nazev === nazev;
            if (sel) vybrana = true;
            return `<option value="${hodnota}"${sel ? ' selected' : ''}>${rjEsc(popis)}</option>`;
        };
        const volby = ['<option value="">— tvar —</option>']
            .concat(RJ_PREDVOLBY.map((t, i) => moznost('p' + i, t, t.nazev)))
            .concat(ulozene.map((t, i) => moznost('u' + i, t, '★ ' + t.nazev)));
        const jeUlozena = ulozene.some(t => t.nazev === nazev);
        return `<div class="rj-nast">
                <span title="Tvar rozjezdu — kolik útoků z kterého zdroje, kdo přeposílá, kolik dní. Vybráním se použije (země zdrojů zůstanou, cíle se vyprázdní). ★ = tvoje uložené.">struktura
                    <select data-predvolba>${volby.join('')}</select></span>
                <span class="rj-tg" data-ulozit-strukturu title="Uložit tenhle tvar jako „${rjEsc(nazev)}“ (bez zemí a čísel)">uložit</span>
                ${jeUlozena ? `<span class="rj-tg" data-smaz-strukturu title="Smazat uložený tvar „${rjEsc(nazev)}“">✕</span>` : ''}
                <span title="Kolik dní se plánuje (dnes / zítra / pozítří)">dny
                    <span class="rj-tg" data-dny="-1"${st.dny <= 1 ? ' style="opacity:.4;"' : ''}>−</span>
                    <span class="rj-tg" data-dny="1"${st.dny >= 3 || P.vetve.length > rjMaxVetvi(st.dny + 1) ? ' style="opacity:.4;"' : ''}${st.dny < 3 && P.vetve.length > rjMaxVetvi(st.dny + 1) ? ` title="Na ${st.dny + 1} dny jde nejvýš ${rjMaxVetvi(st.dny + 1)} útoků dnes — nejdřív některé uber"` : ''}>+</span></span>
                ${P.zdroje.length < RJ_MAX_ZDROJU ? '<span class="rj-tg" data-pridat-zdroj title="Další země, ze které se dnes útočí">+ zdroj</span>' : ''}
                <span class="rj-sedy" title="Neutrálce denně přibude 1–2 šestky (obrana 5), 0–2 mágů (4) a 0–1 obyvatel. Počítá se nejhorší případ.">odhad: obrana +${RJ_NARUST} a +${RJ_OBYV_DEN} obyvatel za den</span>
            </div>`;
    }

    function rjPostav() {
        if (!rjKoren) return;
        rjZahodDobehly();
        const P = rjPlan;
        if (rjPosunNaDnes(P) | rjSrovnejDen0(P)) rjUloz();
        rjHotoveTed = rjHotove(P);

        if (!rjVlastni && rjData && rjData.moje.length) {
            const moje = rjData.moje.map(m => String(m.id));
            const plati = (z) => !!z.zem && moje.indexOf(String(z.zem)) > -1;
            P.zdroje.forEach((z, i) => {
                if (plati(z)) return;
                z.zem = rjNovyZdroj(P, P.zdroje.filter((y, j) => j !== i && plati(y))).zem || rjData.moje[0].id;
            });
        }
        const st = rjSt(P), cile = rjCileStruktury(P, st);

        const sloupce = ['minmax(0,1fr)', 'minmax(0,1fr) 16px minmax(0,1fr)', 'minmax(0,1fr) 16px minmax(0,1fr) 16px minmax(0,0.75fr)'][st.dny - 1];
        let mrizka = RJ_DNY.slice(0, st.dny).map((n, i) => (i ? '<div></div>' : '') + `<div class="rj-sloupec">${n}</div>`).join('');
        P.zdroje.forEach((z, zi) => {
            mrizka += `<div style="grid-column: 1 / -1;">${rjZdrojRadek(zi)}</div>`;
            P.vetve.forEach(b => { if (b.zdroj === zi) mrizka += rjRadekVetve(b, st, cile); });
        });

        const sbaleno = rjSbaleno(), male = rjZaklad() === 'male';
        if (rjOkno && rjOkno.dataset.sirka) {
            const plna = cislo(rjOkno.dataset.sirka);
            rjOkno.style.setProperty('width', (sbaleno ? Math.min(330, plna) : male ? Math.min(310, plna) : plna) + 'px', 'important');
            rjUmisti(parseInt(rjOkno.style.left, 10) || 0, parseInt(rjOkno.style.top, 10) || 0);
        }
        const hlavicka = rjHlavicka();
        if (sbaleno) {
            rjKoren.querySelector('.rj-telo').innerHTML = hlavicka.replace('class="rj-hlavicka"', 'class="rj-hlavicka" style="border:0;margin:0;padding:0;"');
            rjObnov();
            return;
        }
        if (male) { rjPostavMale(hlavicka); return; }

        const zemeZdroju = P.zdroje.map(z => String(z.zem || '')).filter(Boolean);
        if (!rjVlastni && zemeZdroju.length && (rjHrdinoveZ !== zemeZdroju.join(',') || rjHrdinoveZastarali(P))) rjNactiHrdiny(zemeZdroju);
        if (rjHrdinove && rjSrovnejHrdinu(P)) rjUloz();
        if (!rjVlastni && !rjRust) rjNactiRust();

        rjDoplnHrdinu(P);
        const hrdinove = rjHrdinoveVolby(P);

        rjKoren.querySelector('.rj-telo').innerHTML = hlavicka + '<div class="rj-rozlozeni"><div class="rj-nastaveni">' + rjRadekStruktury() + `
${(() => {

            const budget = (cesta, ikona, co, plati, titulek) => rjPrepinac(cesta,
                'Budget <img class="rj-ik" src="/images/' + ikona + '" alt="' + co + '">', P[cesta] && plati, !plati,
                'Budget (' + co + '): ' + (plati ? titulek : 'jednotky téhle rasy nic takového nestojí.'));
            const ovladani = `${budget('omezRytire', 'sluzby/de.gif', 'DEky', true, 'Navrhni použije službu rytíř (×1,1) co nejméně — jen u útoků, které bez něj nestačí (i za cenu větších ztrát). Upozorní, jen když je rytíř potřeba u všech útoků. Ruční zaškrtnutí R tím zakázané není. Má přednost před Budgetem na zlato a manu.')}
                ${budget('budgetZl', 's/mon.gif', 'zlato', rjPlatiRasa('zl'), 'Navrhni najde verb, který stojí nejmíň zlata i s domy — klidně víc jedniček místo dvojek. Bez něj hledá co nejmíň jednotek.')}
                ${budget('budgetMana', 's/man.gif', 'mana', rjPlatiRasa('mana'), 'Navrhni najde verb, který stojí nejmíň many. Bez něj hledá co nejmíň jednotek.')}
                <span class="rj-tg${P.maxVerb ? ' rj-on' : ''}" data-tg="maxVerb" title="Navrhni naverbuje, co limit a rozpočet dovolí, místo obvyklého „jen co je potřeba". Na rozjezd to není třeba — hodí se, když jdeš na kontakt s nepřítelem a chceš dopředu poslat co největší armádu.">Max verb</span>
                <span class="rj-tg${P.stavbyVidet ? ' rj-on' : ''}" data-stavby title="Zobrazí u každého zdroje útočné stavby. Jsou jen na zkoušku: zaškrtnutá stavba se přičte k síle dnešních útoků z té země a její cena do rozpočtu. Skript nikde nekontroluje, jestli tam opravdu stojí.">Útočné stavby</span>
                <span class="rj-tg${P.porodVidet ? ' rj-on' : ''}" data-porod title="Zobrazí u každého zdroje sýpku a magický háj a porodnost země. Co v zemi stojí (podle auto_domy), svítí samo a vypnout nejde; ostatní jde zaškrtnout na zkoušku — zvětší přírůstek obyvatel, a tím verb max. Počítá se, jen dokud je tohle tlačítko zapnuté. Cena se do rozpočtu nepočítá, jen do řádku Stavby.">Porodnost</span>
                ${

 ''}
                <span class="rj-tg rj-on rj-velke" data-navrhni title="Spočítá dnešní útoky, přesuny bokem a přeposílky tak, aby všechny útoky prošly. Cíle, hrdinu a ‚přeposílá' nechá.">Navrhni</span>
                <span data-o="navrh"></span>`;
            return rjVlastni ? rjRadekVlastni(ovladani) : `<div class="rj-nast">
                <span title="Hrdina, který jde s útokem označeným H. Roletka = tvoji hrdinové ve zdrojích (staty z hero.asp); útok a % jdou přepsat ručně.">hrdina <select data-hrdina>${hrdinove}</select> útok <input class="rj-n" data-k="heroAbs" value="${cislo(P.heroAbs)}"> + <input class="rj-n" data-k="heroPct" value="${cislo(P.heroPct)}"> %</span>
                ${ovladani}
            </div>`;
        })()}</div>
            <div class="rj-plan"><div class="rj-mrizka${rjSt(P).dny <= 2 ? ' rj-siroke' : ''}" style="grid-template-columns: ${sloupce};">${mrizka}</div></div>
            <div class="rj-konec"><div class="rj-chyby" data-o="chyby"></div>
            <div class="rj-souhrn"><div data-o="souhrn"></div>
                <div class="rj-r" style="margin-top:2px;${rjVlastni ? ' display:none;' : ''}"><b style="color:#ffcc00;">Kol do verbu</b>
                    <input class="rj-n" data-k="kol" value="${P.kol === '' || P.kol == null ? '' : cislo(P.kol)}" placeholder="${rjKola()}" title="Kolik kol odehraješ před verbem — obyvatelé mezitím přibudou. Prázdné = zbývající kola dnes.">
                    <label title="Navrhni zkusí, jestli plán projde i s menším počtem kol, a to nejmenší sem zapíše. Kola jsou cennější než pár jednotek navíc. Rozpočet do toho nepočítá — míň kol znamená i míň vydělaného zlata."><input type="checkbox" data-c="kolMin"${P.kolMin ? ' checked' : ''}> nejmíň</label>
                    <span class="rj-sedy">(prázdné = zbývající kola dnes)</span></div>
                <div class="rj-r" style="margin-top:2px;"><b style="color:#ffcc00;">Rozpočet</b>
                    <input class="rj-n" style="width:60px;" data-k="rozpocetZl" value="${cislo(P.rozpocetZl) || ''}" placeholder="zlato" title="Kolik zlata můžeš dnes dát na verb a domy (ve všech zdrojích dohromady)"> zl
                    <input class="rj-n" style="width:50px;" data-k="rozpocetMana" value="${cislo(P.rozpocetMana) || ''}" placeholder="mana" title="Kolik many můžeš dnes dát na verb"> many
                    <span data-o="rozpocet"></span></div>
                <div class="rj-r" style="margin-top:6px; justify-content:flex-end; gap:6px;">
                    <span class="rj-tg" data-export title="Zkopíruje celý plán do schránky jako text v rámečcích (třeba do Discordu): dnes (přesun) > zítra > pozítří, H = hrdina, R = rytíř, P = bez vyhlášení války (−30 %)">kopírovat</span>
                    <span class="rj-tg" data-kostra title="Zkopíruje KOSTRU plánu na jeden řádek (struktura, země, hrdina) — dá se poslat a načíst zpátky tlačítkem načíst. Čísla se nepřenášejí, po načtení se dopočítají přes Navrhni.">export</span>
                    <span class="rj-tg" data-nacist title="Vloží kostru (z tlačítka export) a podle ní přestaví plán. Musí být pro tutéž mapu; zdroje musí být tvoje a hrdina s týmiž parametry, jinak použij vlastní zadání ✎.">načíst</span>
                    <span class="rj-tg" data-reset title="Smazat celý plán rozjezdu">vymazat</span></div></div></div></div>`;
        rjObnov();
    }

    function rjObranaSlotu(z) {
        if (!z) return 0;
        const a = z.zitra || [0, 0, 0];
        return rjObranaVojska()(a[0], a[1], a[2], !!z.hrdina);
    }

    function rjObranaVojska() {
        const u = UnitStats[rjRasa()];
        const o1 = u[1].defence, o2 = u[2].defence, o3 = u[3].defence, hr = rjHrdinaObrana();
        return (a, b, c, hrdina) => {
            const h = hrdina ? hr : null;
            return Math.floor((a * o1 + b * o2 + c * o3) * (100 + (h ? h.pct : 0)) / 100) + (h ? h.abs : 0);
        };
    }

    const RJ_CIL_TITUL = 'Kolik obrany má v dobyté zemi zůstat přes noc. Navrhni to bere jako podmínku: pošle tolik, aby zem padla a tahle obrana v ní zbyla, a zbytek nechá doma (s „max“ pošle všechno). Prázdné = nehlídá se.';

    const RJ_T3_TITUL = 'Kolik trojek má v dobyté zemi ráno stát, přesně. Navrhni rozdělí trojky na útok a přesun tak, aby jich padlo co nejmíň (s Budgetem co nejlevněji). Se zapnutým Střet! jdou všechny útokem. Ostatní útoky z téhle země pak trojky nedostanou, dokud u nich nevyplníš číslo.';
    function rjPolickoTrojek(x) {
        const n = rjT3(rjPlan.sloty[x]);
        return `<span class="rj-t3" title="${RJ_T3_TITUL}"><span class="rj-sedy">trojek =</span> <input class="rj-n" data-k="sloty.${x}.t3" value="${n == null ? '' : n}"><span class="rj-req" data-o="${x}.t3Req"></span></span>`;
    }

    rjDoplnky.obrana = (x, bezCile, navic) => `<div class="rj-r"><span class="rj-l" title="Obrana vojska, které v téhle zemi zůstane stát přes noc (přeživší + přesuny). Obyvatelé ani stavby se nepočítají — patří zemi, ze které útočíš. Hrdina jen tam, kde opravdu skončí.">obrana</span><b data-o="${x}.obrana"></b>${bezCile ? '' : `
        <span class="rj-sedy">≥</span><input class="rj-n rj-pu" data-k="sloty.${x}.obr" value="${rjCil(rjPlan.sloty[x]) || ''}" placeholder="chci" title="${RJ_CIL_TITUL}"><span class="rj-req" data-o="${x}.obrReq"></span>`}${navic || ''}</div>`;

    function rjHrdinaObrana() {
        const h = (rjHrdinove || []).filter(q => String(q.id) === String((rjPlan || {}).hrdina))[0];
        return h ? { abs: cislo(h.obrana), pct: cislo(h.pctObrana) } : null;
    }

    function rjKolikProObranu(x, cil, vst) {
        const P2 = JSON.parse(JSON.stringify(rjPlan));
        const zkus = (n) => {
            P2.sloty[x].u = rjPlan.sloty[x].u.slice();
            P2.sloty[x].u[0] = cislo(P2.sloty[x].u[0]) + n;
            return rjObranaSlotu(rjSpocti(P2, vst).sloty[x]);
        };
        let hi = 1;
        while (hi <= 1024 && zkus(hi) < cil) hi *= 2;
        if (hi > 1024) return null;
        let lo = 0;
        while (lo < hi) { const m = (lo + hi) >> 1; if (zkus(m) >= cil) hi = m; else lo = m + 1; }
        return lo;
    }

    function rjDoplnHrdinu(P) {
        if (rjVlastni || P.hrdina || !rjHrdinove || !rjHrdinove.length) return;
        const h = rjHrdinove[0];
        P.hrdina = String(h.id); P.heroAbs = h.utok; P.heroPct = h.pctUtok;
        P.heroZ = { abs: h.utok, pct: h.pctUtok };
        rjUloz();
    }

    function rjSrovnejHrdinu(P) {
        if (rjVlastni || !P || !P.hrdina || !rjHrdinove) return false;
        const h = rjHrdinove.find(x => String(x.id) === String(P.hrdina));
        if (!h) return false;
        const z = P.heroZ;
        if (z && (cislo(P.heroAbs) !== cislo(z.abs) || cislo(P.heroPct) !== cislo(z.pct))) return false;
        const zmena = cislo(P.heroAbs) !== cislo(h.utok) || cislo(P.heroPct) !== cislo(h.pctUtok);
        const novaZnacka = !z || cislo(z.abs) !== cislo(h.utok) || cislo(z.pct) !== cislo(h.pctUtok);
        P.heroAbs = h.utok; P.heroPct = h.pctUtok;
        P.heroZ = { abs: h.utok, pct: h.pctUtok };
        if (zmena) P.navrhInfo = '';
        return zmena || novaZnacka;
    }

    const RJ_HRDINOVE_ZNOVU_MS = 30000;
    function rjHrdinoveZastarali(P) {
        const HS = window.DarkElfUtils.HeroStaty;
        if (!HS || !P || !P.hrdina || !rjHrdinove) return false;
        if (Date.now() - rjHrdinoveKdy < RJ_HRDINOVE_ZNOVU_MS) return false;
        if (!rjHrdinove.some(h => String(h.id) === String(P.hrdina))) return false;
        return HS.get(P.hrdina) === null;
    }

    function rjHrdinoveVolby(P) {
        const hrdinaMimo = rjHrdinove && P.hrdina && !rjHrdinove.some(h => String(h.id) === String(P.hrdina))
            ? `<option value="${rjEsc(P.hrdina)}" selected>hrdina z plánu (${cislo(P.heroAbs)}, +${cislo(P.heroPct)} %)</option>` : '';
        return rjHrdinove === null ? '<option value="">(načítám…)</option>'
            : [hrdinaMimo].concat(rjHrdinove.map(h =>
                `<option value="${rjEsc(h.id)}"${String(P.hrdina) === String(h.id) ? ' selected' : ''}>${rjEsc(h.jmeno || ('hrdina ' + h.id))} (${h.utok}, +${h.pctUtok} %)${P.zdroje.length > 1 ? ' · ' + rjEsc(rjJmeno(h.zem)) : ''}</option>`)).join('')
              + (rjHrdinove.length ? '' : '<option value="" disabled>ve zdrojích není tvůj hrdina</option>');
    }

    function rjObnov() {
        if (!rjKoren) return;
        const vst = rjVstupy();
        const v = rjSpocti(rjPlan, vst), st = rjSt();
        const T3 = rjTrojky(rjPlan, st, vst.hotove);
        rjKoren.querySelectorAll('[data-k$=".t3"]').forEach(e => { e.placeholder = e.dataset.k.split('.')[1] in T3 ? '0' : ''; });
        const o = {};
        const nastav = (k, html) => { o[k] = html; };
        Object.keys(v.sloty).forEach(x => {
            const z = v.sloty[x];
            const kdy = ['dnešní', 'zítřejší', 'pozítřejší'][z.den] || '';
            if (z.pu) {
                nastav(x + '.pu', z.pu.pu + (z.pu.rucne ? '' : (z.den ? ` <span class="rj-sedy" title="odhad: ${kdy} obrana s nárůstem ${RJ_NARUST} + ${RJ_OBYV_DEN} obyvatel za den${z.pu.presne ? ', složení neutrálky známé' : ', složení odhadnuté (10 + den obyvatel)'}">odhad${z.pu.presne ? '' : '?'}</span>` : '')));
            } else nastav(x + '.pu', '<span class="rj-zle-t">?</span>');
            nastav(x + '.sila', z.pu ? `<span class="${z.ok ? 'rj-ok-t' : 'rj-zle-t'}">${z.sila}${z.ok ? ' ✓' : ' ✗ (−' + (z.pu.pu - z.sila) + ')'}</span>` : z.sila);
            nastav(x + '.padli', rjNic(z.padli) ? '' : 'padne −' + z.padli.join('·−'));

            const obr = rjObranaSlotu(z);
            nastav(x + '.obrana', obr + (z.hrdina && rjHrdinaObrana() ? ' <span class="rj-sedy">s hrdinou</span>' : ''));

            if (x in T3) nastav(x + '.t3Req', !z.pu ? '' : z.ok && z.zitra[2] === T3[x] ? '<span class="rj-ok-t">✓</span>'
                : '<span class="rj-zle-t">✗ ' + (z.zitra || [0, 0, 0])[2] + '</span>');
            else nastav(x + '.t3Req', '');

            const cil = rjCil(rjPlan.sloty[x]);
            if (!cil || !z.pu) nastav(x + '.obrReq', '');
            else if (z.ok && cil <= obr) nastav(x + '.obrReq', '<span class="rj-ok-t">✓</span>');
            else {
                const n = z.den === 0 && rjKarta ? rjKolikProObranu(x, cil, vst) : null;
                nastav(x + '.obrReq', n ? '<span class="rj-zle-t">+' + n + ' jedniček</span>'
                    : '<span class="rj-zle-t">' + (rjKarta && z.den === 0 ? 'tolik jich tam nedostaneš' : '✗ (−' + (cil - obr) + ')') + '</span>');
            }

            const zombieTxt = !(z.zombie || z.zombieMax) ? ''
                : ` <span class="rj-sedy" title="Bonus rasy Nekromantů: 10 % ze zabitých nepřátelských vojáků a obyvatel se ihned po dobytí země přemění na zombie (jednotky prvního stupně), v zemi musí být volné domy. Plán s nimi nepočítá — vstanou navíc.">(+${rjZombieRozsah(z)} zombie navíc)</span>`;
            if (z.zitra) nastav(x + '.zitra', rjTri(z.zitra) + zombieTxt);
            if (z.den >= 1 && z.ok) nastav(x + '.prezili', rjTri(z.prezili) + zombieTxt);

            if (z.zbyde) nastav(x + '.zbyde', (z.chybi && !rjNic(z.chybi))
                ? `<span class="rj-zle-t" title="Útok a přesun dohromady chtějí víc, než v ${x} bude">chybí ${rjTri(z.chybi)}</span>`
                : rjTri(z.zbyde));
            if (z.prisun) nastav(x + '.prisun', rjNic(z.prisun) ? '<span class="rj-sedy">—</span>' : rjTri(z.prisun));
            if (z.prisun && !rjNic(z.prisun)) nastav(x + '.prisunTxt', '(z toho přesun ' + rjTri(z.prisun) + ')');
            if (z.den >= 1 && z.u) nastav(x + '.u', rjTri(z.u));
            if (z.silaDalsi != null) nastav(x + '.silaDalsi', z.silaDalsi);
        });

        Object.keys(v.sloty).forEach(x => {
            const z = v.sloty[x], s = rjPlan.sloty[x];
            const zn = (z.hrdina ? 'H' : '') + (s && s.r ? 'R' : '') + (s && s.w ? 'P' : '');
            let t = rjTri(z.u) + (zn ? ' <b>' + zn + '</b>' : '');
            if (z.den === 0 && z.presun && !rjNic(z.presun)) t += ` <span class="rj-sedy" title="přesun bokem">+ ${rjTri(z.presun)}</span>`;
            if (z.pu) t += ` <span class="${z.ok ? 'rj-ok-t' : 'rj-zle-t'}">${z.sila}/${z.pu.pu} ${z.ok ? '✓' : '✗'}</span>`;

            const cilO = rjCil(s), mamO = cilO ? rjObranaSlotu(z) : 0;
            if (cilO) t += ` <span class="${z.ok && mamO >= cilO ? 'rj-ok-t' : 'rj-zle-t'}" title="obrana, která v zemi zůstane přes noc / kolik chceš">obr. ${mamO}/${cilO}</span>`;
            if (s && rjDal(s) === 'nic' && st.dalsi[x]) t += ' <span class="rj-sedy">dál neútočí</span>';
            if (s && rjDal(s) === 'presun' && st.dalsi[x]) {
                const roz = rjPlan.rozdel[x] || {};
                const kam = (v.cile[z.den + 1] || []).filter(y => Array.isArray(roz[y]) && !rjNic(roz[y])).map(y => y + ' ' + rjTri(roz[y]));
                t += '<br><span class="rj-sedy">přeposílá' + (kam.length ? ' → ' + kam.join(', ') : '') + '</span>';
            }
            nastav('m.' + x, t);
        });

        const SO = rjStavOdeslani(rjPlan, rjDnesniDen(rjPlan, st));
        if (SO) Object.keys(SO.kroky).forEach(x => {
            const o = SO.kroky[x], dnes = o.den === SO.dnes, z = v.sloty[x], casti = [];
            const pu = z && z.pu ? z.pu.pu : null;
            if (o.utok) {
                const malo = pu != null && o.utok.sila < pu;
                casti.push(`<span class="${malo ? 'rj-zle-t' : 'rj-ok-t'}" title="Útok už letí (seznam útoků): síla ${o.utok.sila}${pu != null ? ', potřeba ' + pu : ''}">✓ ${o.utok.sila}${malo ? ' &lt; ' + pu : ''}</span>`);

                if (z && z.sila && Math.abs(z.sila - o.utok.sila) > 1) {
                    casti.push(`<span style="color:#ffaa33;" title="Odeslaný útok má sílu ${o.utok.sila}, čísla v kartě dávají ${z.sila} — asi odešlo jiné složení. Odemkni (🔒) a čísla srovnej, ať plán počítá se skutečností.">(plán ${z.sila})</span>`);
                }
            } else if (o.utok === null && dnes) {
                casti.push('<span class="rj-sedy" title="V seznamu odeslaných útoků zatím není">○ útok</span>');
            }
            const ok = o.presuny.filter(Boolean).length, n = o.presuny.length;
            if (n && (ok || dnes)) {
                casti.push(`<span class="${ok === n ? 'rj-ok-t' : 'rj-sedy'}" title="Přesuny do ${x}: v seznamu odeslaných ${ok} z ${n}">${ok === n ? '✓' : '○'} přesun${n > 1 ? ' ' + ok + '/' + n : ''}</span>`);
            }
            nastav(x + '.odeslano', casti.join(' '));
        });

        Object.keys(rjPlan.sloty).forEach(x => {
            const zam = !!rjHotoveTed[x], odem = rjPlan.odemknuto && rjPlan.odemknuto[x] === rjHerniDen();
            if (!zam && !odem) return;
            const tl = zam
                ? `<span class="rj-zamek" data-odemkni="${x}" title="Hotovo (odesláno nebo už po něm) — čísla jsou pevná, Navrhni na ně nesáhne a jejich vojsko se počítá jako odeslané. Klik = odemknout.">🔒</span>`
                : `<span class="rj-zamek" data-odemkni="${x}" title="Odemčeno — Navrhni může čísla měnit. Klik = zase zamknout.">🔓</span>`;
            const k = x + '.odeslano';
            nastav(k, (o[k] ? o[k] + ' ' : (zam && !(SO && SO.kroky[x] && SO.kroky[x].utok) ? '<span class="rj-sedy">hotovo</span> ' : '')) + tl);
        });
        const seZombie = rjSilaSeZombie(v, vst);
        Object.keys(seZombie).forEach(x => {
            const [a, b] = seZombie[x], pu = v.sloty[x].pu.pu;
            nastav(x + '.seZombie', `<span class="rj-sedy" title="Kdyby se počítalo i s oživlými zombie (bonus rasy) — nejméně: dnešní a zítřejší při nejmenším růstu neutrálky, nejvíc: při plném růstu. Plán s nimi nepočítá; zombie z přeposílající země se do cíle dostanou, jen když je přepošleš.">se zombie <b>${a === b ? a : a + '–' + b}</b></span> `
                + (b >= pu ? (a >= pu ? '<span class="rj-ok-t">vyjde</span>' : '<span style="color:#ffaa33;">může vyjít</span>') : '<span class="rj-zle-t">ani tak</span>'));
        });

        Object.keys(v.sloty).forEach(x => {
            const z = v.sloty[x], s = rjPlan.sloty[x];
            if (!z.pu || z.ok || !s || !z.u) return;
            const kam = z.den === 0 ? 'do útoku' : (z.den === 1 ? 'do přesunu bokem dnes do ' + st.pred[x] : '');

            const cil = z.den === 0 ? x : st.pred[x], hc = rjHotoveTed[cil];
            const zamceno = !!hc && (z.den === 0 ? hc.u : hc.p);
            const Z = cil != null ? v.verb.zdroje[st.zdroj(cil)] : null;
            const volno = Z ? rjNezaporne(rjOdecti(Z.doma, Z.zDomova)) : [0, 0, 0];
            const verbZbyva = !Z || Z.maxVerb == null ? Infinity : Math.max(0, Z.maxVerb - Z.celkem);
            for (let i = 0; i < 3; i++) {
                const n = rjKolikJesteTreba(i, z.u, z.pu.pu, c => vst.sila(c, z.hrdina, !!s.r, !!s.w));
                if (!n) continue;

                const vzb = cil != null && !rjSmiVerb(rjPlan.zdroje[st.zdroj(cil)], i) ? 0 : verbZbyva;
                const nejde = z.den >= 2 ? '' : zamceno ? 'odesláno — zamčeno 🔒'
                    : volno[i] + vzb < n ? `ze zdroje ${rjEsc(rjJmenoZdroje(st.zdroj(cil)))} už nejde: doma volných ${volno[i]}, verb zbývá ${vzb}` : '';
                nastav(x + '.req' + i, z.den >= 2 || nejde
                    ? `<span class="rj-req rj-req-ne" title="Chybí ${n} jednotek ${i + 1}. stupně${nejde ? ' — ' + nejde : ''}">(+${n})</span>`
                    : `<span class="rj-req" data-pridej="${x}.${i}.${n}" title="Přidat ${n} jednotek ${i + 1}. stupně ${kam} — pak útok stačí">(+${n})</span>`);
            }
        });
        const pocetChyb = v.chyby.length;

        const maleOkno = !!rjKoren.querySelector('.rj-male');
        nastav('stav', rjBeh ? '<span class="rj-sedy">⏳ počítá…</span>' : pocetChyb ? `<span class="rj-zle-t">⚠ ${pocetChyb}</span>`
            : (Object.keys(v.sloty).length ? `<span class="rj-ok-t">✓ vychází</span>` : '')
              + (v.verb.celkem && !maleOkno ? ` <span class="rj-sedy">· verb ${rjTri(v.verb.verb)}</span>` : ''));
        nastav('doma', rjTri(v.verb.doma));

        const navrhTxt = maleOkno ? rjPlan.navrhInfo.replace(/(verb \d+·\d+·\d+) \([^)]*\)/, '$1') : rjPlan.navrhInfo;
        nastav('navrh', rjBeh ? rjPrubehHtml()
            : rjZastaveno ? '<span class="rj-sedy">Navrhni zastaveno, plán zůstal, jak byl</span>'
            : navrhTxt ? `<span class="${/nevyšlo/.test(navrhTxt) ? 'rj-zle-t' : 'rj-ok-t'}"${/⚠/.test(navrhTxt) && !/nevyšlo/.test(navrhTxt) ? ' style="color:#ffaa33;"' : ''}>${rjEsc(navrhTxt)}</span>` : '');
        nastav('chyby', v.chyby.map(c => '⚠ ' + (c.slot === 'verb' ? '' : c.slot + ': ') + rjEsc(c.text)).join('<br>'));

        const V = v.verb, nZ = V.zdroje.length;
        const limitTxt = (Z, i) => {
            if (Z.maxVerb == null) return '';
            const pv = (vst.zdroje[i] || {}).priv;
            const detail = !pv ? '' : ` <span class="rj-sedy" title="Limit verbu = obyvatelé po ${pv.kol} kolech − ${Math.round(vst.rezerva * 100)} % domů (i dokoupených, aby se obyvatelé s vojskem vešli). Odeslané vojsko limit nemění — vojáci venku bydlí v domech až do přepočtu.${pv.zAutoDomu ? (pv.sypka || pv.haj ? ' Přírůstek se sýpkou/hájem podle auto_domy.' : ' Přírůstek podle auto_domy.') : ' Bez auto_domy — počítá se bez sýpky a háje.'}">`
                + `(po ${pv.kol} kolech: obyvatel ${pv.obyvTed} → ${pv.obyvatel}`
                + (pv.sypkaZk || pv.hajZk ? ' s ' + [pv.sypkaZk ? 'sýpkou' : '', pv.hajZk ? 'hájem' : ''].filter(Boolean).join(' a ') + ' na zkoušku' : '')
                + (pv.dokupRust ? `, dokoupit ${pv.dokupRust} domů` : '') + `)</span>`;

            const { zbyva, nej, utok } = rjZbyvaVerbu(Z, i);
            const navic = utok
                ? ` <span class="rj-sedy" title="Kdybys ten zbytek naverboval v ${nej + 1}. stupni. Orientačně — bez rytíře, hrdiny a staveb.">(≈ útok ${utok})</span>` : '';
            return `${Z.maxVerb}` + detail + ` · plán ${Z.celkem} · ` + (Z.celkem > Z.maxVerb
                ? `<span class="rj-zle-t">přes o ${Z.celkem - Z.maxVerb}</span>`
                : `<span class="rj-ok-t">zbývá ${zbyva}</span>${navic}`);
        };
        const domyTxt = (D) => D ? `na ${D.vojaku} vojáků je potřeba ${D.potreba}, máš ${D.mas}`
            + (D.dokup ? ` → dokoupit <b>${D.dokup}</b> za <b style="color:#ffcc00;">${D.zlato}</b> zl` : ' <span class="rj-ok-t">✓</span>') : '';

        V.zdroje.forEach((Z, i) => {
            const kam = Object.keys(v.sloty).filter(y => v.sloty[y].den === 0 && v.sloty[y].presunZ && v.sloty[y].presunZ[i]);

            nastav('m.z' + i + '.verb', Z.celkem ? ` · verb ${rjTri(Z.verb)}` : '');
            nastav('m.z' + i + '.jinam', kam.length ? '⇢ přesun ' + kam.map(y => `<b>${y}</b> ${rjTri(v.sloty[y].presunZ[i])}`).join(' · ') : '<span class="rj-sedy">⇢ přesun jinam: nic</span>');
            const zustane = rjNezaporne(rjOdecti(Z.doma, Z.zDomova));
            nastav('z' + i + '.posila', `odešle <b>${rjTri(Z.zDomova)}</b> · zůstane ${rjTri(zustane)}`
                + (Z.celkem ? ` · <span style="color:#ffcc00;">naverbovat ${rjTri(Z.verb)}</span>` : ''));
        });
        V.zdroje.forEach((Z, i) => {
            nastav('z' + i + '.doma', rjTri(Z.doma));

            const zd = rjPlan.zdroje[i] || {};
            const vlastniLimit = zd.limit;
            const psany = vlastniLimit !== '' && vlastniLimit != null;
            nastav('z' + i + '.rucne', !rjVlastni && rjRucniZdroj(zd) ? '✎' : '');
            nastav('z' + i + '.max', (Z.maxVerb == null ? '<span class="rj-sedy">?</span>'
                : (psany || rjVlastni ? '' : `${Z.maxVerb} `) + `<span class="rj-sedy">(plán ${Z.celkem})</span>`)
                + (Z.maxVerb != null && Z.celkem > Z.maxVerb ? ' <span class="rj-zle-t">✗</span>' : ''));
            if (rjPlan.porodVidet && !rjVlastni) nastav('z' + i + '.porod', rjPorodRadek(i, (vst.zdroje[i] || {}).priv, zd.po || {}));
            if (!rjVlastni && rjKoren) {
                const pole = rjKoren.querySelector(`[data-k="zdroje.${i}.limit"]`);
                if (pole) pole.placeholder = Z.maxVerb == null ? '?' : String(Z.maxVerb);
            }
        });
        const stavbyTxt = V.stavbyZlato || V.stavbyMana
            ? `<br><b style="color:#ffcc00;">Stavby</b> <b class="dec-gold" style="color:#ffcc00;">${V.stavbyZlato}</b> zl`
              + (V.stavbyMana ? ` + <b style="color:#88aaff;">${V.stavbyMana}</b> many` : '')
              + ` <span class="rj-sedy">(útočné stavby, cechy k verbu a sýpka/háj na zkoušku — jen informativně, do rozpočtu se nepočítají)</span>` : '';
        const naverbovat = `<b style="color:#ffcc00;">Naverbovat</b> ${V.celkem ? rjTri(V.verb) + ` = <b class="dec-gold" style="color:#ffcc00;">${V.zlato}</b> zl + <b style="color:#88aaff;">${V.mana}</b> many` : '<span class="rj-ok-t">nic, stačí co máš</span>'}`;

        const padliV = Object.keys(v.sloty).reduce((a, x) => rjSecti(a, v.sloty[x].padli), [0, 0, 0]);
        const zaplatis = V.zlato + V.domyZlato;
        const usetreno = rjKolaStrop() - rjKola();
        const celkem = `<div class="rj-r rj-celkem"><b style="color:#ffcc00;">Celkem</b>`
            + ` <b class="dec-gold" style="color:#ffcc00;">${zaplatis}</b> zl`
            + (V.mana ? ` + <b style="color:#88aaff;">${V.mana}</b> many` : '')
            + ` <span class="rj-sedy">(verb ${V.zlato}${V.domyZlato ? ' + domy ' + V.domyZlato : ''})</span>`
            + ` · <b>${rjKola()}</b> ${rjKola() === 1 ? 'kolo' : (rjKola() >= 2 && rjKola() <= 4 ? 'kola' : 'kol')}`
            + (usetreno > 0 ? ` <span class="rj-ok-t">(ušetřeno ${usetreno})</span>` : '')
            + ` · padne <b>${rjTri(padliV)}</b>`
            + (V.stavbyZlato ? ` · <span class="rj-sedy">stavby ${V.stavbyZlato} zl navíc</span>` : '')
            + `</div>`;

        const podrobnosti = (html) => `<details class="rj-podrobnosti"${rjPodrobnosti ? ' open' : ''}><summary>Podrobnosti</summary>${html}</details>`;
        if (nZ === 1) {
            const Z = V.zdroje[0];
            nastav('souhrn', podrobnosti(`<b style="color:#ffcc00;">Dnes z domova</b> ${rjTri(Z.zDomova)} <span class="rj-sedy">(útoky + přesuny)</span>`
                + ` · doma ${rjTri(Z.doma)}`
                + (Z.maxVerb != null ? `<br><b style="color:#ffcc00;">Verb max</b> ` + limitTxt(Z, 0) : '')
                + (Z.domy ? `<br><b style="color:#ffcc00;">Domy</b> ` + domyTxt(Z.domy) : '') + stavbyTxt) + naverbovat + celkem);
        } else {
            nastav('souhrn', podrobnosti(V.zdroje.map((Z, i) => `<b style="color:#ffcc00;">${rjEsc(rjJmenoZdroje(i))}</b> ze země ${rjTri(Z.zDomova)}`
                    + ` · doma ${rjTri(Z.doma)} · verb ${rjTri(Z.verb)}`
                    + ` · <span title="Všechno vojsko v zemi dnes — doma + naverbované. Na domy se počítá všechno; Navrhni ho mezi zeměmi vyrovnává, kde smí přesun jinam.">vojsko <b data-vojsko="${i}">${Z.doma[0] + Z.doma[1] + Z.doma[2] + Z.celkem}</b></span>`
                    + (Z.maxVerb != null ? ` · <span class="rj-sedy">max</span> ` + limitTxt(Z, i) : '')
                    + (Z.domy ? `<br><span style="padding-left:12px;">domy ${domyTxt(Z.domy)}</span>` : '')).join('<br>') + stavbyTxt)
                + naverbovat + ' <span class="rj-sedy">(všechny zdroje)</span>' + celkem);
        }

        const jenPosila = {};
        rjPlan.zdroje.forEach((z, zi) => {
            if (!z.jinam || rjPlan.zdroje.length < 2 || rjVlastni) return;
            const x = st.den[0].find(y => st.zdroj(y) === zi && !rjPlan.sloty[y].zem);
            if (!x) return;
            const pj = (y) => { const a = (rjPlan.sloty[y].pj || [])[zi]; return (Array.isArray(a) ? a : [0, 0, 0]).map(cislo); };
            const cile = st.den[0].filter(y => rjPlan.sloty[y].zem && st.zdroj(y) !== zi && !rjNic(pj(y)));
            if (!cile.length) return;
            const hotovo = cile.filter(y => rjHotoveTed[y] && rjHotoveTed[y].pj[zi]).length;
            jenPosila[x] = hotovo === cile.length;
            if (!hotovo && !(SO && SO.dnes === 0)) return;
            nastav(x + '.odeslano', `<span class="${hotovo === cile.length ? 'rj-ok-t' : 'rj-sedy'}" title="Přesuny z ${rjEsc(rjJmenoZdroje(zi))} do útoků ostatních zdrojů: odesláno ${hotovo} z ${cile.length}">`
                + `${hotovo === cile.length ? '✓' : '○'} přesun ${hotovo}/${cile.length}</span>`
                + (hotovo === cile.length ? ' <span title="Odesláno — čísla jsou pevná (odemknout jde u útoku, kam přesun jde)">🔒</span>' : ''));
        });

        const RZ = V.rozpocet;
        nastav('rozpocet', !RZ ? '<span class="rj-sedy">(nevyplněno = nekontroluje se)</span>'
            : !(RZ.zbyvaZl < 0 || RZ.zbyvaMana < 0)
                ? `<span class="rj-ok-t">✓</span> po verbu a domech zbyde ${[RZ.zbyvaZl != null ? RZ.zbyvaZl + ' zl' : '', RZ.zbyvaMana != null ? RZ.zbyvaMana + ' many' : ''].filter(Boolean).join(' + ')}`
                : `<span class="rj-zle-t">chybí ${[RZ.zbyvaZl < 0 ? (-RZ.zbyvaZl) + ' zl' : '', RZ.zbyvaMana < 0 ? (-RZ.zbyvaMana) + ' many' : ''].filter(Boolean).join(' + ')}</span>`);

        rjKoren.querySelectorAll('[data-o]').forEach(el => {
            const k = el.getAttribute('data-o');
            el.innerHTML = (k in o) ? o[k] : '';
        });

        rjKoren.querySelectorAll('[data-karta]').forEach(el => {
            const x = el.getAttribute('data-karta'), z = v.sloty[x];
            if (x in jenPosila) { el.classList.toggle('rj-ok', jenPosila[x]); el.classList.remove('rj-zle'); return; }
            el.classList.toggle('rj-ok', !!(z && z.pu && z.ok));
            el.classList.toggle('rj-zle', !!(z && z.pu && !z.ok));
        });
        rjKresliSipky(v, vst);
    }

    function rjNastavCestu(cesta, hodnota) {
        const casti = cesta.split('.');
        let obj = rjPlan;
        for (let i = 0; i < casti.length - 1; i++) {
            const k = casti[i];
            if (obj[k] == null || typeof obj[k] !== 'object') obj[k] = /^\d+$/.test(casti[i + 1]) ? [0, 0, 0] : {};
            obj = obj[k];
        }
        obj[casti[casti.length - 1]] = hodnota;
    }

    const RJ_USEK = 30;

    const rjOtiskVstupu = () => JSON.stringify([rjPlan, rjVstupy(), rjHrdinove]);

    function rjSpustNavrhni(pokus) {
        if (rjBeh || !rjPlan) return;
        if (rjPosunNaDnes(rjPlan) | rjSrovnejDen0(rjPlan)) rjUloz();
        rjZastaveno = false;
        const beh = rjBeh = { plan: JSON.parse(JSON.stringify(rjPlan)), otisk: rjOtiskVstupu(), vypocet: null,
                              od: Date.now(), popis: '', ukazano: 0, kanal: new MessageChannel() };
        const konec = (chyba) => {
            rjBeh = null;
            beh.kanal.port1.close();
            if (chyba) {

                console.error('Rozjezd: Navrhni spadl', chyba);
                rjPlan.navrhInfo = 'Navrhni: nevyšlo — chyba výpočtu (' + (chyba && chyba.message || chyba) + ')';
            } else if (rjOtiskVstupu() === beh.otisk) {
                rjPlan = beh.plan;
            } else if ((pokus || 0) < 3) {
                rjSpustNavrhni((pokus || 0) + 1);
                return;
            } else rjPlan.navrhInfo = 'Navrhni: nevyšlo — plán se během počítání měnil, zkus to znovu';
            rjUloz();
            rjZamkni(false);
            if (rjKoren) rjPostav();
        };
        const kousek = () => {
            if (rjBeh !== beh) return;
            const plan = rjPlan;
            let hotovo = false, chyba = null;
            rjPlan = beh.plan;
            try {
                if (!beh.vypocet) beh.vypocet = rjNavrhni();
                const doKdy = performance.now() + RJ_USEK;
                do {
                    const r = beh.vypocet.next();
                    hotovo = r.done;
                    if (!hotovo && r.value) beh.popis = r.value;
                } while (!hotovo && performance.now() < doKdy);
            } catch (err) { chyba = err || new Error('neznámá'); }
            finally { rjPlan = plan; }
            if (chyba || hotovo) { konec(chyba); return; }
            rjUkazPrubeh();

            beh.kanal.port2.postMessage(0);
        };
        beh.kanal.port1.onmessage = kousek;
        rjZamkni(true);
        if (rjKoren) rjObnov();
        setTimeout(kousek, 50);
    }

    function rjZastav() {
        if (!rjBeh) return;
        rjBeh.kanal.port1.close();
        rjBeh = null;
        rjZastaveno = true;
        rjZamkni(false);
        if (rjKoren) rjObnov();
    }

    function rjZamkni(ano) {
        const telo = rjKoren && rjKoren.querySelector('.rj-telo');
        if (telo) telo.classList.toggle('rj-zamek', !!ano);
    }

    function rjPrubehTxt() {
        const s = Math.floor((Date.now() - rjBeh.od) / 1000);
        return 'Navrhni počítá…' + (s ? ' ' + s + ' s' : '') + (rjBeh.popis ? ' · ' + rjBeh.popis : '');
    }
    const rjPrubehHtml = () => `<span class="rj-pocita"><i>⏳</i> <span data-prubeh>${rjEsc(rjPrubehTxt())}</span></span>
        <span class="rj-tg" data-stop title="Zastaví výpočet (i klávesou Esc). Plán zůstane, jaký byl před Navrhni.">Zastavit</span>`;

    function rjUkazPrubeh() {
        const ted = Date.now();
        if (!rjKoren || ted - rjBeh.ukazano < 200) return;
        rjBeh.ukazano = ted;
        const el = rjKoren.querySelector('[data-prubeh]');
        if (el) el.textContent = rjPrubehTxt();
    }

    function rjObsluha(e) {
        const t = e.target;
        if (rjBeh) {

            if (e.type !== 'click') return;
            if (t.dataset.stop !== undefined) { rjZastav(); return; }
            if (!t.closest('.rj-zavrit') && t.dataset.sbal === undefined && t.dataset.male === undefined) return;
        }
        if (e.type === 'click') {
            if (t.closest('.rj-zavrit')) { rjZavri(true); return; }
            const zamek = t.closest('[data-odemkni]');
            if (zamek) {
                const x = zamek.getAttribute('data-odemkni'), P = rjPlan;
                P.odemknuto = P.odemknuto || {};
                if (P.odemknuto[x] === rjHerniDen()) delete P.odemknuto[x]; else P.odemknuto[x] = rjHerniDen();
                P.navrhInfo = '';
                rjUloz(); rjPostav(); return;
            }
            if (t.dataset.plus) {
                if (t.classList.contains('rj-off')) return;
                rjPlan.sloty[t.dataset.plus].zem = String(rjZemeTady());
                rjPlan.sloty[t.dataset.plus].pu = ''; rjPlan.sloty[t.dataset.plus].obr = ''; rjPlan.sloty[t.dataset.plus].t3 = '';
                rjNovyCilDnes(t.dataset.plus);
                rjUloz(); rjPostav(); return;
            }
            if (t.dataset.navrhni !== undefined) {
                rjSpustNavrhni();
                return;
            }
            if (t.dataset.vlastni !== undefined) {

                rjUloz();
                rjVlastni = !rjVlastni;
                window.DarkElfUtils.Cache.set(RJ_NS, RJ_KLIC_REZIM, rjVlastni, Date.now() + 7 * 24 * 3600 * 1000);
                rjPlan = rjNactiPlan();
                rjPostav(); return;
            }
            if (t.dataset.sbal !== undefined) {
                const r = rjRezim();
                rjNastavRezim(/^sbalene/.test(r) ? (r.split(':')[1] || 'plne') : 'sbalene:' + r);
                rjPostav(); return;
            }
            if (t.dataset.kreslit !== undefined) { rjPrepniKresleni(); return; }
            if (t.dataset.male !== undefined) {
                rjNastavRezim(rjZaklad() === 'male' ? 'plne' : 'male');
                rjPostav(); return;
            }

            if (t.dataset.ulozitStrukturu !== undefined) {
                const ok = rjUlozStrukturu(rjPlan);
                rjPostav();
                const tl = rjKoren && rjKoren.querySelector('[data-ulozit-strukturu]');
                if (tl) { tl.textContent = ok ? 'uloženo ✓' : 'uložit nešlo'; setTimeout(() => { if (tl.isConnected) tl.textContent = 'uložit'; }, 2000); }
                return;
            }
            if (t.dataset.smazStrukturu !== undefined) {
                rjSmazStrukturu(rjNazevStruktury(rjPlan));
                rjPostav(); return;
            }
            if (t.dataset.dny) {
                const dny = Math.min(3, Math.max(1, rjSt().dny + parseInt(t.dataset.dny, 10)));

                if (dny > rjSt().dny && rjPlan.vetve.length > rjMaxVetvi(dny)) {
                    rjPlan.navrhInfo = 'Na ' + dny + ' dny jde nejvýš ' + rjMaxVetvi(dny) + ' útoků dnes — nejdřív některé uber';
                    rjPostav(); return;
                }
                rjPlan.dny = dny;
                rjPlan.navrhInfo = '';
                rjUloz(); rjPostav(); return;
            }
            if (t.dataset.pridatZdroj !== undefined) {
                if (rjPlan.zdroje.length >= RJ_MAX_ZDROJU) return;
                rjPlan.zdroje.push(rjNovyZdroj(rjPlan));
                rjPridejVetev(rjPlan.zdroje.length - 1);
                rjUloz(); rjPostav(); return;
            }
            if (t.dataset.smazZdroj !== undefined) {
                rjSmazZdroj(cislo(t.dataset.smazZdroj));
                rjUloz(); rjPostav(); return;
            }
            if (t.dataset.pridatVetev !== undefined) {
                rjPridejVetev(cislo(t.dataset.pridatVetev));
                rjUloz(); rjPostav(); return;
            }
            if (t.dataset.smaz) {
                rjSmazSlot(t.dataset.smaz);
                rjUloz(); rjPostav(); return;
            }
            if (t.dataset.pridej) {
                const [x, i, n] = t.dataset.pridej.split('.');

                const st = rjSt(), zitra = st.denKroku[x] === 1;
                const kam = zitra ? st.pred[x] : x;
                const pole = zitra ? 'p' : 'u';
                const a = (rjPlan.sloty[kam][pole] || [0, 0, 0]).map(k => cislo(k));
                a[cislo(i)] += cislo(n);
                rjPlan.sloty[kam][pole] = a;
                rjUloz(); rjPostav(); return;
            }
            if (t.dataset.dal) {
                const [x, dal] = t.dataset.dal.split(':');
                rjPlan.sloty[x].dal = dal;
                rjPlan.navrhInfo = '';
                rjUloz(); rjPostav(); return;
            }
            if (t.dataset.stavby !== undefined) {
                rjPlan.stavbyVidet = !rjPlan.stavbyVidet;
                rjUloz(); rjPostav(); return;
            }
            if (t.dataset.porod !== undefined) {
                rjPlan.porodVidet = !rjPlan.porodVidet;
                rjPlan.navrhInfo = '';
                rjUloz(); rjPostav(); return;
            }

            const po = t.closest('[data-po]');
            if (po) {
                if (po.classList.contains('rj-off')) return;
                const [zi, b] = po.getAttribute('data-po').split('.');
                const z = rjPlan.zdroje[cislo(zi)];
                if (z) {
                    z.po = Object.assign({}, z.po);
                    if (z.po[b]) delete z.po[b]; else z.po[b] = true;
                    rjPlan.navrhInfo = '';
                }
                rjUloz(); rjPostav(); return;
            }

            const tg = t.closest('[data-tg]');
            if (tg) {
                if (tg.classList.contains('rj-off')) return;

                const cesta = tg.getAttribute('data-tg');
                const casti = cesta.split('.');
                let obj = rjPlan;
                for (let i = 0; i < casti.length - 1 && obj; i++) obj = obj[casti[i]];
                if (obj) obj[casti[casti.length - 1]] = !obj[casti[casti.length - 1]];

                const proti = ['budgetZl', 'budgetMana', 'maxVerb'];
                if (proti.includes(cesta) && rjPlan[cesta]) proti.forEach(k => { if (k !== cesta) rjPlan[k] = false; });

                const mStret = /^sloty\.([A-Z]+)\.stret$/.exec(cesta);
                if (mStret && obj && obj.stret) {
                    const krok = mStret[1], H = rjHotoveTed[krok] || { pj: {} };
                    if (!H.p) rjPlan.sloty[krok].p = [0, 0, 0];
                    (rjPlan.sloty[krok].pj || []).forEach((_, i) => { if (!H.pj[i]) rjPlan.sloty[krok].pj[i] = [0, 0, 0]; });
                    Object.keys(rjPlan.rozdel || {}).forEach(z => { if (rjPlan.rozdel[z]) delete rjPlan.rozdel[z][krok]; });
                }
                rjPlan.navrhInfo = '';
                rjUloz(); rjPostav(); return;
            }

            const st = t.closest('[data-st]');
            if (st) {
                const [zi, b] = st.getAttribute('data-st').split('.');
                const z = rjPlan.zdroje[cislo(zi)];
                if (z) {
                    z.st = Object.assign({}, z.st);
                    if (z.st[b]) delete z.st[b]; else z.st[b] = true;
                    rjPlan.navrhInfo = '';
                }
                rjUloz(); rjPostav(); return;
            }
            if (t.dataset.export !== undefined) {

                let text;
                try { text = rjExport(); }
                catch (err) { console.error('Rozjezd: kopírování spadlo', err); t.textContent = 'kopírování nešlo'; return; }
                rjDoSchranky(text, t, 'kopírovat');
                return;
            }
            if (t.dataset.kostra !== undefined) {
                let text;
                try { text = rjKostra(); }
                catch (err) { console.error('Rozjezd: export kostry spadl', err); t.textContent = 'export nešel'; return; }
                rjDoSchranky(text, t, 'export');
                return;
            }
            if (t.dataset.nacist !== undefined) {

                const w = (rjOkno && rjOkno.ownerDocument && rjOkno.ownerDocument.defaultView) || window;
                const text = w.prompt('Vlož kostru rozjezdu (Ctrl+V). Načtení přepíše dosavadní plán.', '');
                if (!text || !text.trim()) return;
                rjPlanZKostry(text).then(P => {
                    rjPlan = P;
                    rjUloz(); rjPostav();
                }, err => {
                    rjPlan.navrhInfo = 'Načíst: nevyšlo — ' + err.message;
                    rjPostav();
                });
                return;
            }
            if (t.dataset.reset !== undefined) {
                if (!confirm('Smazat celý plán rozjezdu?')) return;
                rjPlan = rjVychozi();
                rjUloz(); rjPostav(); return;
            }
            return;
        }

        if (t.dataset.k) {
            const cesta = t.dataset.k;

            const hodnota = (/\.pu$/.test(cesta) || /\.t3$/.test(cesta) || cesta === 'kol' || /\.limit$/.test(cesta)
                             || /^zdroje\.\d+\.dom\.\d$/.test(cesta))
                ? t.value.trim() : Math.max(0, parseInt(t.value, 10) || 0);
            rjNastavCestu(cesta, hodnota);

            rjKoren.querySelectorAll('[data-k="' + cesta + '"]').forEach(el => { if (el !== t) el.value = t.value; });
            rjPlan.navrhInfo = '';
            rjUloz(); rjObnov(); return;
        }
        if (e.type !== 'change') return;
        if (t.dataset.c) {
            rjNastavCestu(t.dataset.c, t.checked);

            if (/^zdroje\.\d+\.jinam$/.test(t.dataset.c)) { rjPlan.navrhInfo = ''; rjUloz(); rjPostav(); return; }
            rjUloz(); rjObnov(); return;
        }
        if (t.dataset.zvz !== undefined) {

            const [zi, t2] = t.dataset.zvz.split('.').map(cislo);
            const z = rjPlan.zdroje[zi];
            if (z) {
                z.verbZ = [0, 1, 2].map(i => rjSmiVerb(z, i));
                z.verbZ[t2] = t.checked;
                rjPlan.navrhInfo = '';
            }
            rjUloz(); rjObnov(); return;
        }
        if (t.dataset.zem) {
            rjPlan.sloty[t.dataset.zem].zem = t.value;
            rjPlan.sloty[t.dataset.zem].pu = ''; rjPlan.sloty[t.dataset.zem].obr = ''; rjPlan.sloty[t.dataset.zem].t3 = '';
            rjNovyCilDnes(t.dataset.zem);
            rjUloz(); rjPostav(); return;
        }
        if (t.dataset.predvolba !== undefined) {
            const m = /^([pu])(\d+)$/.exec(t.value);
            const tvar = m ? (m[1] === 'p' ? RJ_PREDVOLBY : rjUlozeneStruktury())[+m[2]] : null;
            if (tvar) { rjPouzijStrukturu(rjPlan, tvar); rjUloz(); }
            rjPostav(); return;
        }
        if (t.dataset.zdroj !== undefined) {
            const z = rjPlan.zdroje[cislo(t.dataset.zdroj)];
            if (z) { z.zem = t.value; rjPlan.hrdina = ''; rjPlan.navrhInfo = ''; }
            rjUloz(); rjPostav(); return;
        }
        if (t.dataset.vlastniZem !== undefined) {

            const m = t.value.match(/#(\d+)\s*$/);
            let id = m ? m[1] : null;
            if (!id) {
                const mapa = window.DarkElfUtils.Cache.get('api', 'map_json');
                const shoda = ((mapa && mapa.zeme) || []).filter(z => (z.zeme || '').toLowerCase() === t.value.trim().toLowerCase());
                if (shoda.length === 1) id = String(shoda[0].id);
            }
            const z = rjPlan.zdroje[cislo(t.dataset.vlastniZem)];
            if (z && id && id !== String(z.zem)) { z.zem = id; rjPlan.navrhInfo = ''; rjUloz(); rjPostav(); }
            return;
        }
        if (t.dataset.rasa !== undefined) { rjPlan.rasa = t.value; rjPlan.navrhInfo = ''; rjUloz(); rjPostav(); return; }
        if (t.dataset.hrdina !== undefined) {
            const h = (rjHrdinove || []).find(x => String(x.id) === t.value);
            rjPlan.hrdina = t.value;
            if (h) { rjPlan.heroAbs = h.utok; rjPlan.heroPct = h.pctUtok; rjPlan.heroZ = { abs: h.utok, pct: h.pctUtok }; }
            else delete rjPlan.heroZ;
            rjUloz(); rjPostav(); return;
        }
    }

    const RJ_ID = 'rj-okno', RJ_ZNOVU = 'de_rozjezd_otevreny';

    const rjLigaTed = () => window.DarkElfUtils.getLeague() || 'ALL';
    function rjZnovuOtevrit() {
        try {
            const v = sessionStorage.getItem(RJ_ZNOVU);
            if (v && v === rjLigaTed()) return true;
            if (v) sessionStorage.removeItem(RJ_ZNOVU);
        } catch (e) { }
        return false;
    }

    function rjRamy() {
        const out = [window];
        try {
            const ramy = (window.parent && window.parent.frames) ? window.parent.frames : [];
            for (let i = 0; i < ramy.length; i++) {
                try { if (ramy[i] && ramy[i].document && out.indexOf(ramy[i]) === -1) out.push(ramy[i]); } catch (e) { }
            }
        } catch (e) { }
        return out;
    }

    function rjRamProOkno() {
        if (jeMapa) return window;
        let nej = window, plochaNej = 0;
        rjRamy().forEach(w => {
            try {
                if (!w.document || !w.document.body) return;

                if (w.document.body.tagName === 'FRAMESET') return;
                const plocha = (w.innerWidth || 0) * (w.innerHeight || 0);
                if (plocha > plochaNej) { nej = w; plochaNej = plocha; }
            } catch (e) { }
        });
        return nej;
    }

    function rjEscKlavesa(e) {
        if (e.key !== 'Escape') return;
        if (rjBeh) rjZastav(); else rjZavri(true);
    }

    function rjUmisti(left, top) {
        const okno = rjOkno;
        if (!okno) return;
        const w = okno.ownerDocument.defaultView || window;
        const W = w.innerWidth || 800, H = w.innerHeight || 600, sirka = okno.offsetWidth || 300;

        left = Math.max(RJ_VIDET - sirka, Math.min(left, W - RJ_VIDET));
        top = Math.max(0, Math.min(top, H - 30));
        okno.style.setProperty('left', Math.round(left) + 'px', 'important');
        okno.style.setProperty('top', Math.round(top) + 'px', 'important');
        okno.style.setProperty('max-height', Math.max(120, H - top - 8) + 'px', 'important');
    }

    function rjUlozPozici() {
        if (!rjOkno) return;
        try {
            localStorage.setItem(RJ_POZICE, JSON.stringify({ left: parseInt(rjOkno.style.left, 10) || 0,
                                                            top: parseInt(rjOkno.style.top, 10) || 0 }));
        } catch (e) { }
    }

    function rjNactiPozici() {
        try { const p = JSON.parse(localStorage.getItem(RJ_POZICE)); return p && isFinite(p.left) && isFinite(p.top) ? p : null; }
        catch (e) { return null; }
    }

    function rjTahni(e) {
        const t = e.target;
        if (e.button !== 0 || !t || !t.closest || !t.closest('.rj-hlavicka')) return;
        if (t.closest('.rj-btn, select, input, label')) return;
        const okno = rjOkno, doc = okno.ownerDocument;
        const r = okno.getBoundingClientRect();
        const dx = e.clientX - r.left, dy = e.clientY - r.top;
        e.preventDefault();
        const pohyb = (ev) => rjUmisti(ev.clientX - dx, ev.clientY - dy);
        const konec = () => {
            doc.removeEventListener('mousemove', pohyb, true);
            doc.removeEventListener('mouseup', konec, true);
            rjUlozPozici();
        };
        doc.addEventListener('mousemove', pohyb, true);
        doc.addEventListener('mouseup', konec, true);
    }

    function rjPrstemJakoMys(kde, najdi, zrus) {
        kde.addEventListener('touchstart', (e) => {
            if (e.touches.length !== 1) return;
            const start = e.touches[0], prvek = najdi(e, start);
            if (!prvek) return;
            e.preventDefault();
            const cil = (e.composedPath && e.composedPath()[0]) || e.target;
            const doc = prvek.ownerDocument, okno = doc.defaultView;
            const posli = (typ, komu, b) => komu.dispatchEvent(new okno.MouseEvent(typ, {
                clientX: b.clientX, clientY: b.clientY, button: 0, buttons: typ === 'mouseup' ? 0 : 1,
                bubbles: true, cancelable: true, composed: true, view: okno }));
            let posledni = start, hnul = false;
            const pohyb = (ev) => {
                if (ev.touches.length !== 1) { konec(ev, true); return; }
                ev.preventDefault();
                posledni = ev.touches[0];
                if (Math.hypot(posledni.clientX - start.clientX, posledni.clientY - start.clientY) > 8) hnul = true;
                if (hnul) posli('mousemove', doc, posledni);
            };
            const konec = (ev, preruseno) => {
                cil.removeEventListener('touchmove', pohyb);
                cil.removeEventListener('touchend', pusteni);
                cil.removeEventListener('touchcancel', preruseni);
                if (ev.cancelable) ev.preventDefault();
                if (preruseno && zrus) zrus();
                posli('mouseup', doc, posledni);
                rjSkryjPopisSipky();

                if (!hnul && !preruseno && cil !== prvek && cil.click) setTimeout(() => cil.click(), 10);
            };
            const pusteni = (ev) => konec(ev, false), preruseni = (ev) => konec(ev, true);

            cil.addEventListener('touchmove', pohyb, { passive: false });
            cil.addEventListener('touchend', pusteni, { passive: false });
            cil.addEventListener('touchcancel', preruseni);
            posli('mousedown', prvek, start);
        }, { capture: true, passive: false });
    }

    function rjOkrajOkna(e) {
        const okno = rjOkno;
        if (!okno || rjSbaleno() || rjZaklad() === 'male') return null;
        const r = okno.getBoundingClientRect(), x = e.clientX;
        if (x >= r.left && x <= r.left + RJ_OKRAJ) return 'l';
        const prava = r.left + okno.clientLeft + okno.clientWidth;
        if (x >= prava - RJ_OKRAJ && x <= prava + 1) return 'p';
        return null;
    }

    function rjSirkaKurzor(e) {
        if (rjOkno) rjOkno.style.setProperty('cursor', rjOkrajOkna(e) ? 'ew-resize' : 'auto', 'important');
    }

    function rjSirkaTahni(e) {
        const kraj = e.button === 0 ? rjOkrajOkna(e) : null;
        if (!kraj) return;
        e.preventDefault();
        e.stopPropagation();
        const okno = rjOkno, doc = okno.ownerDocument, w = doc.defaultView || window;
        const r = okno.getBoundingClientRect(), x0 = e.clientX, sirka0 = r.width, left0 = r.left;
        const pohyb = (ev) => {
            const dx = ev.clientX - x0;
            const sirka = Math.round(Math.max(RJ_MIN_SIRKA, Math.min(sirka0 + (kraj === 'p' ? dx : -dx), w.innerWidth || 1600)));
            okno.dataset.sirka = String(sirka);
            okno.style.setProperty('width', sirka + 'px', 'important');
            if (kraj === 'l') okno.style.setProperty('left', Math.round(left0 + sirka0 - sirka) + 'px', 'important');
        };
        const konec = () => {
            doc.removeEventListener('mousemove', pohyb, true);
            doc.removeEventListener('mouseup', konec, true);
            try { localStorage.setItem(RJ_SIRKA, okno.dataset.sirka); } catch (er) { }
            rjUmisti(parseInt(okno.style.left, 10) || 0, parseInt(okno.style.top, 10) || 0);
            rjUlozPozici();
        };
        doc.addEventListener('mousemove', pohyb, true);
        doc.addEventListener('mouseup', konec, true);
    }

    function rjZavri(rucne) {
        rjZastav();
        rjZastaveno = false;
        rjRamy().forEach(w => {
            try {
                if (w !== window && w.__deRozjezd) return;
                const el = w.document.getElementById(RJ_ID);
                if (el && el.parentNode) el.parentNode.removeChild(el);
                w.document.removeEventListener('keydown', rjEscKlavesa);
            } catch (e) { }
        });
        rjOkno = null; rjKoren = null;
        rjSmazSipky();
        if (rucne) rjNastavKresleni(false);
        if (rjOdeslaneOdlozeno) { clearTimeout(rjOdeslaneOdlozeno); rjOdeslaneOdlozeno = null; }
        if (rucne) { try { sessionStorage.removeItem(RJ_ZNOVU); } catch (e) { } }
    }

    function rjHlaskaBezMapy() {
        if (!parentTr) return;
        let tr = document.getElementById('rj-bez-mapy');
        if (!tr) {
            tr = document.createElement('tr');
            tr.id = 'rj-bez-mapy';
            tr.innerHTML = `<td colspan="${(targetTd && targetTd.colSpan) || 2}" style="text-align:center;`
                + ' padding:4px 0; color:#ff6666; font-size:11px;">Rozjezd se kreslí do mapy —'
                + ' otevři si rám s mapou a klikni znovu.</td>';
            parentTr.parentElement.appendChild(tr);
        }
        tr.style.display = '';
    }

    async function rjOtevri() {
        if (rjOkno) return;

        if (!jeMapa && window.parent && window.parent !== window && !rjHostitel()) {
            rjHlaskaBezMapy();
            return;
        }
        rjZavri(false);
        const ram = rjRamProOkno(), doc = ram.document;
        const sirkaRamu = ram.innerWidth || 900;
        let ulozena = 0;
        try { ulozena = parseInt(localStorage.getItem(RJ_SIRKA), 10) || 0; } catch (e) { }
        const sirka = Math.max(300, Math.min(ulozena >= RJ_MIN_SIRKA ? ulozena : RJ_VYCHOZI_SIRKA, sirkaRamu - 16));
        const okno = doc.createElement('div');
        okno.id = RJ_ID;
        okno.dataset.sirka = String(sirka);
        const host = {
            'position': 'fixed', 'left': Math.max(8, Math.round((sirkaRamu - sirka) / 2)) + 'px', 'top': '8px',

            'width': sirka + 'px', 'height': 'auto', 'min-height': '0',
            'max-height': Math.max(200, (ram.innerHeight || 600) - 16) + 'px',
            'right': 'auto', 'bottom': 'auto', 'float': 'none', 'transform': 'none', 'line-height': 'normal',
            'overflow': 'auto', 'box-sizing': 'border-box', 'display': 'block', 'margin': '0',
            'padding': '8px 10px', 'z-index': '2147483000', 'background': '#1a1208',
            'border': '1px solid #553311', 'border-radius': '3px', 'box-shadow': '0 4px 14px rgba(0,0,0,0.6)'
        };
        Object.keys(host).forEach(k => okno.style.setProperty(k, host[k], 'important'));
        let koren = okno;
        try { koren = okno.attachShadow({ mode: 'open' }); } catch (e) { koren = okno; }
        const st = doc.createElement('style');
        st.textContent = RJ_CSS;
        koren.appendChild(st);
        const telo = doc.createElement('div');
        telo.className = 'rj-telo';
        telo.textContent = 'Načítám mapu a sousedy…';
        koren.appendChild(telo);
        doc.body.appendChild(okno);
        rjOkno = okno; rjKoren = koren;
        const poz = rjNactiPozici();
        if (poz) rjUmisti(poz.left, poz.top);
        koren.addEventListener('click', rjObsluha);
        koren.addEventListener('mousedown', rjTahni);
        rjPrstemJakoMys(koren, (e) => {
            const t = e.target;
            return t && t.closest && t.closest('.rj-hlavicka') && !t.closest('.rj-btn, select, input, label') ? t : null;
        });
        okno.addEventListener('mousedown', rjSirkaTahni);
        okno.addEventListener('mousemove', rjSirkaKurzor);
        koren.addEventListener('input', rjObsluha);
        koren.addEventListener('change', rjObsluha);

        koren.addEventListener('toggle', (e) => {
            const d = e.target;
            if (!d || !d.classList || !d.classList.contains('rj-podrobnosti')) return;
            rjPodrobnosti = d.open;
            try { localStorage.setItem('de_rozjezd_podrobnosti', d.open ? '1' : '0'); } catch (er) { }
        }, true);
        doc.addEventListener('keydown', rjEscKlavesa);
        if (doc !== document) document.addEventListener('keydown', rjEscKlavesa);
        try { sessionStorage.setItem(RJ_ZNOVU, rjLigaTed()); } catch (e) { }
        rjData = await rjNactiData();
        rjVlastni = window.DarkElfUtils.Cache.get(RJ_NS, RJ_KLIC_REZIM) === true;
        rjPlan = rjNactiPlan();
        rjPostav();
        rjNactiOdeslane();
    }

    function rjKrokyZeZeme(P, zem) {
        const S = P.sloty, st = rjSt(P), kroky = [], z = String(zem);
        const pocty = (a) => (Array.isArray(a) ? a : [0, 0, 0]).map(cislo);
        const zi = P.zdroje.findIndex(q => String(q.zem) === z);

        if (zi >= 0) st.den[0].forEach(x => {
            const s = S[x];
            if (!s || !s.zem) return;
            if (st.zdroj(x) === zi) {
                kroky.push({ x: x, cil: s.zem, typ: 4, t: pocty(s.u), h: !!s.h, r: !!s.r, co: 'útok', den: 0 });
                if (!rjNic(pocty(s.p))) kroky.push({ x: x, cil: s.zem, typ: 1, t: pocty(s.p), co: 'přesun bokem', den: 0 });
            } else if (P.zdroje[zi].jinam) {
                const q = pocty((s.pj || [])[zi]);
                if (!rjNic(q)) kroky.push({ x: x, cil: s.zem, typ: 1, t: q, co: 'přesun', den: 0 });
            }
        });

        Object.keys(S).forEach(x => {
            const s = S[x];
            if (!s || String(s.zem) !== z || !(x in st.denKroku)) return;
            const d = st.denKroku[x];
            if (d + 1 >= st.dny) return;
            if (s.dal === 'presun') {
                const roz = (P.rozdel || {})[x] || {};
                Object.keys(roz).forEach(y => {
                    if (S[y] && S[y].zem && Array.isArray(roz[y]) && !rjNic(pocty(roz[y]))) {
                        kroky.push({ x: y, cil: S[y].zem, typ: 1, t: pocty(roz[y]), co: 'přeposílka', den: d + 1 });
                    }
                });
            } else {
                const y = st.dalsi[x];

                if (y && S[y] && S[y].zem) {
                    kroky.push({ x: y, cil: S[y].zem, typ: 4, t: null, h: rjHrdinaKroky(P, st).indexOf(y) > -1, r: !!S[y].r, co: 'útok vším', den: d + 1 });
                }
            }
        });
        return kroky;
    }

    let rjSipkyHlidac = null, rjSipkyPocet = 0, rjSipkyPopis = null;
    const rjMaSipky = () => !!(window.DarkElfUtils.MapArrows && document.getElementById('maps'));

    function rjSipkyPlanu(P, v, vst) {
        if (!P || !P.sloty || !P.zdroje || rjVlastni) return [];
        const st = rjSt(P), dnes = rjDnesniDen(P, st);
        const cisla = /^Navrhni:/.test(P.navrhInfo || '');
        const sHrdinou = rjHrdinaKroky(P, st);
        const zeme = new Set();
        P.zdroje.forEach(z => { if (z.zem && z.zem !== RJ_VLASTNI_ZEM) zeme.add(String(z.zem)); });
        Object.keys(P.sloty).forEach(x => { const z = P.sloty[x].zem; if (z && z !== RJ_VLASTNI_ZEM) zeme.add(String(z)); });
        const out = [], skutecne = [];
        zeme.forEach(L => rjKrokyZeZeme(P, L).forEach(k => {
            if (k.den < dnes || !k.cil || k.cil === RJ_VLASTNI_ZEM) return;
            if (k.typ === 1 && !cisla) return;
            const z = v && v.sloty ? v.sloty[k.x] : null;
            const a = { rozjezd: true, plan: true, z: +L, do: +k.cil, typ: k.typ, den: k.den - dnes,
                        stitek: k.x, co: k.co, h: !!k.h, r: !!k.r,
                        hrdina: k.typ === 4 && sHrdinou.indexOf(k.x) > -1 };
            if (k.typ === 4 && z && z.pu) a.potreba = z.pu.pu;
            if (cisla) {
                if (k.typ === 4 && z) { a.sila = z.sila; a.stav = z.pu && !z.ok ? 'chybi' : 'ok'; }
                else if (k.typ === 1 && k.t && vst) a.sila = vst.sila(k.t, false, false, false, null);

                a.jde = k.typ === 4 ? (z ? z.u : null) : k.t;
                const zi = k.den === 0 && k.typ === 4 ? P.zdroje.findIndex(q => String(q.zem) === L) : -1;
                const Z = zi > -1 && v && v.verb ? v.verb.zdroje[zi] : null;
                if (Z) { a.verb = Z.verb; a.zbyva = rjZbyvaVerbu(Z, zi); }
            }
            out.push(a);
            const u = (rjOdeslane || []).find(q => q.odkudId === a.z && q.zemeId === a.do && q.typ === a.typ);
            if (u && skutecne.indexOf(u) === -1) skutecne.push(u);
        }));
        skutecne.forEach(u => out.push({ rozjezd: true, z: u.odkudId, do: u.zemeId, typ: u.typ, sila: u.sila,
            muj: true, odznak: true, hrac: u.utocnikId === null || u.utocnikId === undefined ? '' : u.utocnikId }));
        return out;
    }

    function rjKresliSipky(v, vst) {
        if (rjKarta || !rjMaSipky()) return;
        const sipky = rjSipkyPlanu(rjPlan, v, vst);
        rjSipkyPocet = sipky.length;
        window.DarkElfUtils.MapArrows.set('rozjezd', sipky);
        rjHlidejSipky();
        rjKresliTecky();
    }

    function rjSmazSipky() {
        rjSmazTecky();
        if (!window.DarkElfUtils.MapArrows || !rjSipkyPocet) return;
        rjSipkyPocet = 0;
        window.DarkElfUtils.MapArrows.set('rozjezd', []);
        rjSkryjPopisSipky();
    }

    function rjHlidejSipky() {
        if (rjSipkyHlidac) return;
        const m = document.getElementById('maps');
        if (!m) return;
        let ceka = false;
        rjSipkyHlidac = new MutationObserver((zmeny) => {
            const vrstva = window.DarkElfUtils.MapArrows.vrstva();

            const cizi = zmeny.some(z => Array.from(z.addedNodes).concat(Array.from(z.removedNodes))
                .some(n => n !== vrstva && !(n.id && /^rj-/.test(n.id))));
            if (!cizi || ceka || !(rjSipkyPocet || rjKreslim())) return;
            ceka = true;
            setTimeout(() => {
                ceka = false;
                if (rjSipkyPocet) window.DarkElfUtils.MapArrows.prekresli();
                rjKresliTecky();
            }, 0);
        });
        rjSipkyHlidac.observe(m, { childList: true });
        document.addEventListener('mousedown', rjTahZacni, true);
        rjPrstemJakoMys(document, rjTeckaPodPrstem, rjTahZrus);
        document.addEventListener('contextmenu', rjKresliPravy, true);
        document.addEventListener('mousemove', rjMysNadSipkou, { capture: true, passive: true });
        document.documentElement.addEventListener('mouseleave', rjSkryjPopisSipky);
    }

    function rjTextSipky(s) {
        const p = s.planem || s;
        const casti = [['dnes', 'zítra', 'pozítří'][p.den] || ''];
        if (p.typ === 1) {
            const preposilka = p.co === 'přeposílka';
            if (!preposilka) casti.push('přesun');
            if (p.jde) casti.push((preposilka ? 'přeposílá ' : 'půjde ') + rjTri(p.jde));
        } else {
            if (p.verb) casti.push('verb ' + rjTri(p.verb));
            casti.push((p.jde ? 'půjde ' + rjTri(p.jde) : '') + (p.hrdina ? (p.jde ? ' ' : '') + '+ hrdina' : ''));
            const zb = p.zbyva;
            if (zb && zb.zbyva != null) casti.push(zb.zbyva < 0 ? 'přes limit o ' + (-zb.zbyva)
                : 'zbývá ' + zb.zbyva + (zb.utok ? ' (≈ útok ' + zb.utok + ')' : ''));
        }
        if (s.planem) casti.push('odesláno ' + s.sila);
        return casti.filter(Boolean).join(' · ');
    }

    function rjMysNadSipkou(e) {
        const m = document.getElementById('maps');
        if (!m || !rjSipkyPocet) { rjSkryjPopisSipky(); return; }
        const r = m.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) { rjSkryjPopisSipky(); return; }
        const { x, y, z } = rjBodMapy(e);
        const s = window.DarkElfUtils.MapArrows.naBode(x, y, 8 / z, q => !!(q.rozjezd && q.plan) || !!(q.planem && q.planem.rozjezd));
        if (!s) { rjSkryjPopisSipky(); return; }
        if (!rjSipkyPopis) {
            rjSipkyPopis = document.createElement('section');
            rjSipkyPopis.id = 'rj-popis-sipky';
            rjSipkyPopis.style.cssText = 'position:fixed;z-index:99998;pointer-events:none;background:#170a05;color:#fff;'
                + 'border:1px solid #9a8a70;border-radius:5px;padding:3px 7px;font:bold 12px Arial,sans-serif;white-space:nowrap';
            document.body.appendChild(rjSipkyPopis);
        }
        rjSipkyPopis.textContent = rjTextSipky(s);
        rjSipkyPopis.style.display = 'block';
        const w = rjSipkyPopis.offsetWidth, h = rjSipkyPopis.offsetHeight;
        rjSipkyPopis.style.left = (e.clientX + 14 + w > window.innerWidth ? Math.max(0, e.clientX - 14 - w) : e.clientX + 14) + 'px';
        rjSipkyPopis.style.top = (e.clientY + 14 + h > window.innerHeight ? Math.max(0, e.clientY - 14 - h) : e.clientY + 14) + 'px';
    }

    function rjSkryjPopisSipky() {
        if (rjSipkyPopis) rjSipkyPopis.style.display = 'none';
    }

    const RJ_KRESLI = 'de_rozjezd_kresli';
    const RJ_SVG = 'http://www.w3.org/2000/svg';
    let rjKresliVrstva = null, rjTah = null;
    const rjKreslim = () => { try { return sessionStorage.getItem(RJ_KRESLI) === '1'; } catch (e) { return false; } };
    const rjNastavKresleni = (on) => {
        try { if (on) sessionStorage.setItem(RJ_KRESLI, '1'); else sessionStorage.removeItem(RJ_KRESLI); } catch (e) { }
    };

    rjDoplnky.kreslitTl = () => (rjVlastni || rjSbaleno() || rjKarta || !rjMaSipky()) ? ''
        : `<span class="rj-btn${rjKreslim() ? ' rj-btn-on' : ''}" data-kreslit title="${rjKreslim()
            ? 'Vypnout kreslení na mapě'
            : 'Kreslit plán na mapě: táhni z tečky na sousední neutrálku; pravý klik na šipku útoku ho smaže'}">⤳</span>`;

    function rjPrepniKresleni() {
        const on = !rjKreslim();
        rjNastavKresleni(on);
        if (on && rjZaklad() !== 'male') rjNastavRezim('male');
        rjTahZrus();
        rjPostav();
    }

    function rjSvgPrvek(tag, a) {
        const el = document.createElementNS(RJ_SVG, tag);
        for (const k in a) if (a[k] !== null && a[k] !== undefined) el.setAttribute(k, a[k]);
        return el;
    }

    function rjBodMapy(e) {
        const m = document.getElementById('maps');
        if (!m) return null;
        const r = m.getBoundingClientRect(), z = +m.style.zoom || 1;
        return { z, x: (e.clientX - r.left) / z - m.clientLeft + m.scrollLeft, y: (e.clientY - r.top) / z - m.clientTop + m.scrollTop,
                 uvnitr: e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom };
    }

    function rjTecky() {
        const P = rjPlan;
        if (!P || !P.sloty || rjVlastni) return [];
        const st = rjSt(P), S = P.sloty, dnes = rjDnesniDen(P, st), out = [];
        (rjData ? rjData.moje : []).forEach(z => {
            if (rjSousedniNeutralky(z.id).length) out.push({ zem: String(z.id), slot: null, den: 0 });
        });
        const platne = rjCileStruktury(P, st);
        for (let d = Math.max(0, dnes); d < 2; d++) {
            st.den[d].forEach(x => {
                const s = S[x];
                if (!s || !s.zem || s.zem === RJ_VLASTNI_ZEM) return;
                if (d > 0 && (platne[d] || []).indexOf(x) < 0) return;
                const y = ((P.vetve[st.vetev[x]] || {}).kroky || [])[d + 1];
                if (!y) return;
                if (d + 1 < st.dny && rjUtociDal(s) && S[y] && S[y].zem) return;
                out.push({ zem: String(s.zem), slot: x, den: d + 1 - dnes });
            });
        }
        return out;
    }

    function rjKresliTecky() {
        const m = document.getElementById('maps');
        if (!m || !rjKoren || !rjKreslim() || rjVlastni || rjKarta || rjSbaleno() || !rjMaSipky()) { rjSmazTecky(); return; }
        if (!rjKresliVrstva) {
            rjKresliVrstva = rjSvgPrvek('svg', {});
            rjKresliVrstva.id = 'rj-kresleni';

            rjKresliVrstva.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;'
                + 'pointer-events:none;z-index:17';
        }
        if (rjKresliVrstva.parentNode !== m) m.appendChild(rjKresliVrstva);
        const A = window.DarkElfUtils.MapArrows;
        const tecky = [];
        rjTecky().forEach(t => {
            const c = A.stredZeme(t.zem);
            if (!c) return;
            const k = rjSvgPrvek('circle', { class: 'rj-tecka', cx: c.x, cy: c.y, r: 7,
                fill: A.BARVY_DNU[Math.min(2, Math.max(0, t.den))], stroke: '#fff', 'stroke-width': 2,
                'data-rj-tecka': t.zem, 'data-rj-slot': t.slot || '' });
            k.style.pointerEvents = 'all';
            k.style.cursor = 'crosshair';
            k.style.filter = 'drop-shadow(0 0 2px #000)';
            const titul = rjSvgPrvek('title', {});
            titul.textContent = (t.slot ? t.slot + ' ' : '') + rjJmeno(t.zem) + ' — táhni na sousední neutrálku';
            k.appendChild(titul);
            tecky.push(k);
        });
        rjKresliVrstva.replaceChildren(...tecky);
        if (rjTah && rjTah.g) rjKresliVrstva.appendChild(rjTah.g);
    }

    function rjSmazTecky() {
        rjTahZrus();
        if (rjKresliVrstva && rjKresliVrstva.parentNode) rjKresliVrstva.parentNode.removeChild(rjKresliVrstva);
    }

    function rjObrysyMapy() {
        const J = window.DarkElfUtils, m = document.getElementById('maps');
        const bunka = m && m.querySelector('#position_x1_y1');
        if (!J.Obrysy || !bunka) return null;
        let klic = '';
        try {
            const sh = /mapa([A-Z])\d+_/.exec(getComputedStyle(bunka).backgroundImage || '');
            const odkaz = !sh && document.querySelector('link[href*="de-mapa"]');
            const so = odkaz && /de-mapa([A-Z])\d+/.exec(odkaz.getAttribute('href'));
            klic = sh ? sh[1] : so ? so[1] : '';
        } catch (e) { }
        const body = J.Obrysy.get(klic);
        if (!body) return null;
        const mr = m.getBoundingClientRect(), b = bunka.getBoundingClientRect(), z = +m.style.zoom || 1;
        return { body: body, dx: (b.left - mr.left) / z - m.clientLeft + m.scrollLeft, dy: (b.top - mr.top) / z - m.clientTop + m.scrollTop };
    }

    function rjVPolygonu(body, x, y) {
        let uvnitr = false;
        for (let i = 0, j = body.length - 1; i < body.length; j = i++) {
            const a = body[i], b = body[j];
            if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) uvnitr = !uvnitr;
        }
        return uvnitr;
    }

    function rjTeckaPodPrstem(e, bod) {
        if (!rjKreslim() || !rjKresliVrstva || !rjKresliVrstva.parentNode || rjBeh) return null;
        const m = document.getElementById('maps');
        if (!m || !m.contains(e.target)) return null;
        let nej = null, d = 26;
        rjKresliVrstva.querySelectorAll('[data-rj-tecka]').forEach(t => {
            const r = t.getBoundingClientRect();
            const v = Math.hypot(r.left + r.width / 2 - bod.clientX, r.top + r.height / 2 - bod.clientY);
            if (v <= d) { d = v; nej = t; }
        });
        return nej;
    }

    function rjTahZacni(e) {
        const t = e.target && e.target.closest ? e.target.closest('[data-rj-tecka]') : null;
        if (!t || e.button !== 0 || !rjKreslim() || !rjKoren || rjBeh) return;
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
        rjTahZrus();
        const A = window.DarkElfUtils.MapArrows;
        const odkud = t.getAttribute('data-rj-tecka'), slot = t.getAttribute('data-rj-slot') || null;
        const z = A.stredZeme(odkud);
        if (!z) return;
        const ob = rjObrysyMapy();
        const g = rjSvgPrvek('g', { class: 'rj-tah' });
        const zvyrazneni = rjSvgPrvek('g', {}), odznaky = rjSvgPrvek('g', {});
        if (ob) zvyrazneni.setAttribute('transform', `translate(${ob.dx} ${ob.dy})`);
        const vPlanu = rjCileVPlanu(rjPlan);
        const cile = rjSousedniNeutralky(odkud).map(n => {
            const c = A.stredZeme(n.id);
            if (!c) return null;

            const kdo = vPlanu.get(String(n.id));
            if (kdo && kdo.length) {
                const text = kdo.join(','), sirka = text.length * 7.5 + 10;
                const o = rjSvgPrvek('g', { class: 'rj-vplanu', 'data-rj-cil': n.id });
                o.appendChild(rjSvgPrvek('rect', { x: c.x - sirka / 2, y: c.y - 30, width: sirka, height: 16, rx: 4,
                    fill: '#555', stroke: '#bbb', 'stroke-width': 1 }));
                const tx = rjSvgPrvek('text', { x: c.x, y: c.y - 22, fill: '#ddd', 'font-family': 'Arial', 'font-size': 12,
                    'font-weight': 'bold', 'text-anchor': 'middle', 'dominant-baseline': 'central' });
                tx.textContent = text;
                o.appendChild(tx);
                odznaky.appendChild(o);
                return null;
            }
            const pts = ob && ob.body[n.id];
            let tvar, body = null;
            if (pts) {
                body = pts.trim().split(/\s+/).map(p => p.split(',').map(Number));
                tvar = rjSvgPrvek('polygon', { points: pts, 'stroke-linejoin': 'round' });
            } else {
                tvar = rjSvgPrvek('circle', { cx: c.x, cy: c.y, r: 22 });
            }
            tvar.setAttribute('class', 'rj-dosah');
            tvar.setAttribute('data-rj-cil', n.id);
            Object.assign(tvar.style, { fill: 'rgba(255,176,32,0.18)', stroke: '#ffb020', strokeWidth: '2' });
            (pts ? zvyrazneni : odznaky).appendChild(tvar);

            const text = String(n.pu), sirka = text.length * 7.5 + 10;
            const o = rjSvgPrvek('g', { class: 'rj-pu', 'data-rj-cil': n.id });
            o.appendChild(rjSvgPrvek('rect', { x: c.x - sirka / 2, y: c.y - 30, width: sirka, height: 16, rx: 4,
                fill: '#a8201a', stroke: '#fff', 'stroke-width': 1 }));
            const tx = rjSvgPrvek('text', { x: c.x, y: c.y - 22, fill: '#fff', 'font-family': 'Arial', 'font-size': 12,
                'font-weight': 'bold', 'text-anchor': 'middle', 'dominant-baseline': 'central' });
            tx.textContent = text;
            o.appendChild(tx);
            odznaky.appendChild(o);
            return { id: n.id, c: c, body: body, tvar: tvar };
        }).filter(Boolean);
        const cara = rjSvgPrvek('path', { d: `M ${z.x} ${z.y} L ${z.x} ${z.y}`, fill: 'none', stroke: '#ffb020',
            'stroke-width': 3, 'stroke-dasharray': '9 6', 'stroke-linecap': 'round' });
        cara.style.filter = 'drop-shadow(0 0 1px #000)';
        g.appendChild(zvyrazneni); g.appendChild(odznaky); g.appendChild(cara);
        rjTah = { odkud: odkud, slot: slot, z: z, ob: ob, cile: cile, nad: null, g: g, cara: cara };
        if (rjKresliVrstva) rjKresliVrstva.appendChild(g);
        document.addEventListener('mousemove', rjTahPohyb, true);
        document.addEventListener('mouseup', rjTahKonec, true);
        document.addEventListener('keydown', rjTahKlavesa, true);
    }

    function rjTahCilNaBode(b) {
        if (!rjTah || !b) return null;
        let nej = null, d = 26;
        rjTah.cile.forEach(n => {
            if (n.body) {
                if (rjVPolygonu(n.body, b.x - rjTah.ob.dx, b.y - rjTah.ob.dy)) { nej = n; d = -1; }
                return;
            }
            const v = Math.hypot(b.x - n.c.x, b.y - n.c.y);
            if (d >= 0 && v <= d) { d = v; nej = n; }
        });
        return nej;
    }

    function rjTahPohyb(e) {
        if (!rjTah) return;
        e.preventDefault();
        const b = rjBodMapy(e);
        if (!b) return;
        const z = rjTah.z, nad = rjTahCilNaBode(b);

        const k = nad ? nad.c : b;
        rjTah.cara.setAttribute('d', `M ${z.x} ${z.y} L ${k.x} ${k.y}`);
        if (nad !== rjTah.nad) {
            if (rjTah.nad) rjTah.nad.tvar.style.fill = 'rgba(255,176,32,0.18)';
            if (nad) nad.tvar.style.fill = 'rgba(255,176,32,0.45)';
            rjTah.nad = nad;
        }
    }

    function rjTahKonec(e) {
        if (!rjTah) return;
        e.preventDefault(); e.stopPropagation();
        const tah = rjTah, cil = rjTahCilNaBode(rjBodMapy(e));
        rjTahZrus();

        const spolkni = (ev) => { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation(); };
        document.addEventListener('click', spolkni, true);
        setTimeout(() => document.removeEventListener('click', spolkni, true), 0);
        if (cil) rjZapisTah(tah, cil.id);
    }

    function rjTahKlavesa(e) {
        if (!rjTah || e.key !== 'Escape') return;
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
        rjTahZrus();
    }

    function rjTahZrus() {
        document.removeEventListener('mousemove', rjTahPohyb, true);
        document.removeEventListener('mouseup', rjTahKonec, true);
        document.removeEventListener('keydown', rjTahKlavesa, true);
        if (rjTah && rjTah.g && rjTah.g.parentNode) rjTah.g.parentNode.removeChild(rjTah.g);
        rjTah = null;
    }

    function rjZapisTah(tah, cil) {
        const P = rjPlan;
        if (!P || !P.sloty) return;
        rjPosunNaDnes(P); rjSrovnejDen0(P);
        const S = P.sloty;
        let x = null;
        if (tah.slot) {
            const st = rjSt(P), d = st.denKroku[tah.slot], b = P.vetve[st.vetev[tah.slot]];
            if (d == null || !b || d + 1 > 2) return;
            x = b.kroky[d + 1];
            if (!x) return;
            if ((parseInt(P.dny, 10) || 1) < d + 2 && P.vetve.length > rjMaxVetvi(d + 2)) {
                P.navrhInfo = 'Kreslení: na ' + (d + 2) + ' dny jde nejvýš ' + rjMaxVetvi(d + 2) + ' útoků dnes — nejdřív některé uber';
                rjUloz(); rjPostav(); return;
            }
            if (!S[x]) S[x] = rjNovySlot();
            S[tah.slot].dal = 'utok';
            if (P.rozdel) delete P.rozdel[tah.slot];
            if ((parseInt(P.dny, 10) || 1) < d + 2) P.dny = d + 2;
        } else {
            let zi = P.zdroje.findIndex(z => String(z.zem) === String(tah.odkud));
            const prazdna = (i) => P.vetve.find(v => v.zdroj === i && !((S[v.kroky[0]] || {}).zem));
            if ((zi < 0 || !prazdna(zi)) && P.vetve.length >= rjMaxVetvi(P.dny)
                && !(zi < 0 && P.zdroje.some((z, i) => !z.zem && prazdna(i)))) {
                P.navrhInfo = 'Kreslení: ' + (parseInt(P.dny, 10) > 1 ? 'na ' + P.dny + ' dny ' : '') + 'víc než ' + rjMaxVetvi(P.dny) + ' útoků dnes plán neumí';
                rjUloz(); rjPostav(); return;
            }
            if (zi < 0 && !P.zdroje.some(z => !z.zem) && P.zdroje.length >= RJ_MAX_ZDROJU) {
                P.navrhInfo = 'Kreslení: víc než ' + RJ_MAX_ZDROJU + ' zdrojů plán neumí';
                rjUloz(); rjPostav(); return;
            }
            if (zi < 0) {
                zi = P.zdroje.findIndex(z => !z.zem);
                if (zi < 0) { P.zdroje.push(rjNovyZdroj(P)); zi = P.zdroje.length - 1; }
                P.zdroje[zi].zem = String(tah.odkud);
            }
            const b = prazdna(zi) || rjPridejVetev(zi);
            if (!b) return;
            x = b.kroky[0];
        }
        S[x].zem = String(cil);
        S[x].pu = S[x].obr = S[x].t3 = '';
        rjNovyCilDnes(x);
        P.navrhInfo = '';
        rjUloz(); rjPostav();
    }

    function rjKresliPravy(e) {
        if (!rjKreslim() || !rjKoren || !rjPlan || rjBeh) return;
        const b = rjBodMapy(e);
        if (!b || !b.uvnitr) return;
        const s = window.DarkElfUtils.MapArrows.naBode(b.x, b.y, (e.pointerType === 'touch' ? 18 : 8) / b.z,
            q => !!(q.rozjezd && q.plan && q.typ === 4));
        if (!s || !rjPlan.sloty[s.stitek]) return;
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
        rjSmazSlot(s.stitek);
        rjUloz(); rjPostav();
    }

    function rjOdeslaneUtoky() {
        const TYPY = { 'dobyvačný': 4, 'plenivý': 3, 'přesun': 1 };
        return Array.from(document.querySelectorAll('input[name="zrus"]')).map(ch => {
            let el = ch.nextElementSibling, text = '', sila = null;
            for (let i = 0; i < 4 && el; i++, el = el.nextElementSibling) {
                if (el.tagName === 'FONT' && !text) text = el.textContent;
                else if (el.tagName === 'SPAN' && sila == null) sila = cislo(el.textContent);
            }
            const m = /^\s*(.*?)\s+-\s+(dobyvačný|plenivý|přesun)\s*:?\s*$/i.exec(text);
            return m ? { jmeno: m[1].trim().toLowerCase(), typ: TYPY[m[2].toLowerCase()], sila: sila } : null;
        }).filter(Boolean);
    }

    let rjOdeslane = null, rjOdeslaneCas = 0, rjOdeslaneOdlozeno = null;

    async function rjNactiOdeslane() {
        const A = window.DarkElfUtils.AttacksAPI;
        if (!A || rjVlastni) return;
        const zbyva = 15000 - (Date.now() - rjOdeslaneCas);
        if (zbyva > 0) {
            if (!rjOdeslaneOdlozeno) rjOdeslaneOdlozeno = setTimeout(() => { rjOdeslaneOdlozeno = null; if (rjKoren) rjNactiOdeslane(); }, zbyva + 50);
            return;
        }
        rjOdeslaneCas = Date.now();
        try {
            const data = await A.fetch(true);
            rjOdeslane = data && Array.isArray(data.utoky) ? data.utoky : rjOdeslane;
        } catch (e) { return; }
        if (!rjKoren || !rjPlan || rjSbaleno()) return;

        if (rjPodpisHotovych(rjHotove(rjPlan)) !== rjPodpisHotovych(rjHotoveTed)) rjPostav(); else rjObnov();
    }

    function rjHotove(P) {
        const out = {};
        if (rjVlastni || !P || !P.sloty) return out;
        const st = rjSt(P), S = P.sloty, ut = rjOdeslane || [];
        const dnes = rjDnesniDen(P, st), den = rjHerniDen();
        const pocty = (a) => (Array.isArray(a) ? a : [0, 0, 0]).map(cislo);
        const leti = (zi, x, typ) => {
            const L = +((P.zdroje[zi] || {}).zem);
            return ut.some(u => u.odkudId === L && u.zemeId === +S[x].zem && u.typ === typ);
        };
        st.den[0].forEach(x => {
            const s = S[x];
            if (!s || !s.zem || s.zem === RJ_VLASTNI_ZEM) return;
            if (P.odemknuto && P.odemknuto[x] != null && P.odemknuto[x] === den) return;
            const zi = st.zdroj(x), po = dnes >= 1;

            const h = { zdroj: zi, u: false, p: false, pj: {}, lu: false, lp: false, lpj: {} };
            if (!rjNic(pocty(s.u))) { const l = leti(zi, x, 4); if (po || l) { h.u = true; h.lu = l; } }
            if (!rjNic(pocty(s.p))) { const l = leti(zi, x, 1); if (po || l) { h.p = true; h.lp = l; } }
            rjJinam(P, st, x).forEach(i => {
                if (rjNic(pocty((s.pj || [])[i]))) return;
                const l = leti(i, x, 1);
                if (po || l) { h.pj[i] = true; if (l) h.lpj[i] = true; }
            });
            if (h.u || h.p || Object.keys(h.pj).length) out[x] = h;
        });
        return out;
    }

    function rjOdeslanoZdroju(P, H, jenLeti) {
        const pocty = (a) => (Array.isArray(a) ? a : [0, 0, 0]).map(cislo);
        const z = P.zdroje.map(() => [0, 0, 0]);
        Object.keys(H || {}).forEach(x => {
            const s = P.sloty[x], h = H[x];
            if (jenLeti ? h.lu : h.u) z[h.zdroj] = rjSecti(z[h.zdroj], pocty(s.u));
            if (jenLeti ? h.lp : h.p) z[h.zdroj] = rjSecti(z[h.zdroj], pocty(s.p));
            Object.keys(jenLeti ? h.lpj : h.pj).forEach(i => { if (z[i]) z[i] = rjSecti(z[i], pocty((s.pj || [])[i])); });
        });
        return z;
    }

    const rjHerniDen = () => {
        const mapa = window.DarkElfUtils.Cache.get('api', 'map_json');
        return mapa && mapa.hlavicka && mapa.hlavicka.den != null ? +mapa.hlavicka.den : 0;
    };
    let rjHotoveTed = {};

    let rjPodrobnosti = false;
    try { rjPodrobnosti = localStorage.getItem('de_rozjezd_podrobnosti') === '1'; } catch (e) { }
    const rjPodpisHotovych = (H) => Object.keys(H).sort().map(x => x + ':' + (H[x].u ? 'u' : '') + (H[x].p ? 'p' : '') + Object.keys(H[x].pj).join('')).join(',');

    function rjDen0Zacal(P) {
        const st = rjSt(P), S = P.sloty, M = window.DarkElfUtils.MapAPI;
        const me = M.getMe && M.getMe();
        const ja = me && me.id ? String(me.id) : null;
        const zeme = new Set(P.zdroje.map(z => +z.zem));
        return st.den[0].some(x => {
            const s = S[x];
            if (!s || !s.zem || s.zem === RJ_VLASTNI_ZEM) return false;
            const z = M.getCountry(s.zem);
            if (z && ja && String(z.id_hrac) === ja) return true;
            return (rjOdeslane || []).some(u => u.zemeId === +s.zem && zeme.has(u.odkudId));
        });
    }

    function rjPosunNaDnes(P) {
        if (!P || rjVlastni || !P.sloty || !Array.isArray(P.vetve)) return false;
        const dnes = rjHerniDen();
        if (!(dnes > 0)) return false;
        const st = rjSt(P);
        if (st.dny < 2 || !rjDen0Zacal(P)) return false;

        const novyDen = cislo(P.den0) > 0 ? dnes > cislo(P.den0) : rjDnesniDen(P, st) >= 1;
        if (!novyDen) return false;
        const S = P.sloty;
        const zdroje = P.zdroje.map(z => Object.assign({}, z));
        const zdrojZeme = (zem, jinam) => {
            let i = zdroje.findIndex(z => String(z.zem) === String(zem));
            if (i < 0) { zdroje.push({ zem: String(zem), dom: ['', '', ''], limit: '', jinam: !!jinam,
                                      verbZ: rjVerbZNovy(P) }); i = zdroje.length - 1; }
            else if (jinam) zdroje[i].jinam = true;
            return i;
        };

        const M = window.DarkElfUtils.MapAPI, me = M.getMe && M.getMe();
        const moje = (zem) => { const z = M.getCountry(zem); return !!(z && me && me.id && String(z.id_hrac) === String(me.id)); };
        const vetve = [], presuny = [], neprosly = [];
        P.vetve.forEach(b => {
            const x0 = b.kroky[0], x1 = b.kroky[1], x2 = b.kroky[2], s0 = S[x0];
            if (!s0 || !s0.zem || s0.zem === RJ_VLASTNI_ZEM) {

                if (x1 && S[x1] && S[x1].zem) vetve.push({ zdroj: b.zdroj, kroky: [x1, x2].filter(x => x && S[x]) });
                else [x1, x2].forEach(x => { if (x) delete S[x]; });
                return;
            }
            if (!moje(s0.zem)) {
                neprosly.push(x0);
                [x1, x2].forEach(x => { if (x) delete S[x]; });
                return;
            }
            const zi = zdrojZeme(s0.zem, s0.dal === 'presun');
            if (s0.dal === 'presun') {
                presuny.push([x0, zi]);
                vetve.push({ zdroj: zi, kroky: [] });
                return;
            }
            const s1 = S[x1];
            if (s1) {

                const pr = M.getPrivate(s0.zem) || {};
                s1.u = rjSecti((posadkaZeme(s0.zem) || [0, 0, 0]).slice(),
                               [cislo(pr.venku_war1), cislo(pr.venku_war2), cislo(pr.venku_war3)]);
                s1.p = [0, 0, 0];
                s1.pj = [];

                s1.h = !!s0.h && !s1.hz;
                delete s1.hz;
            }
            vetve.push({ zdroj: zi, kroky: [x1, x2].filter(x => x && S[x]) });
        });

        presuny.forEach(([x0, zi]) => {
            const roz = (P.rozdel || {})[x0] || {};
            Object.keys(roz).forEach(y => {
                if (!S[y] || !Array.isArray(roz[y])) return;
                if (!Array.isArray(S[y].pj)) S[y].pj = [];
                S[y].pj[zi] = roz[y].map(cislo);
            });
        });
        const rozdel = {};
        Object.keys(P.rozdel || {}).forEach(x => { if ((st.denKroku[x] || 0) >= 1) rozdel[x] = P.rozdel[x]; });
        st.den[0].forEach(x => { delete S[x]; });

        const nove = [], preklad = {};
        zdroje.forEach((z, i) => { if (vetve.some(b => b.zdroj === i)) { preklad[i] = nove.length; nove.push(z); } });
        vetve.forEach(b => { b.zdroj = preklad[b.zdroj]; });
        Object.keys(S).forEach(x => {
            const pj = S[x] && S[x].pj;
            if (!Array.isArray(pj)) return;
            const n = [];
            pj.forEach((v, i) => { if (v && (i in preklad)) n[preklad[i]] = v; });
            S[x].pj = n;
        });
        zdroje.length = 0;
        nove.forEach(z => zdroje.push(z));
        P.zdroje = zdroje;
        P.vetve = vetve;
        P.rozdel = rozdel;
        P.dny = st.dny - 1;
        P.vetve.forEach(b => {
            while (b.kroky.length < 3) { const x = rjVolnyStitek(P); b.kroky.push(x); S[x] = rjNovySlot(); }
        });
        P.den0 = dnes;
        P.odemknuto = {};
        P.navrhInfo = 'Plán posunut na dnešek (herní den ' + dnes + '): zítřejší útoky jsou dnešní — Navrhni je doladí'
            + (neprosly.length ? ' · neprošlo ' + neprosly.join(', ') + ', jeho cesta vynechána' : '');
        return true;
    }

    function rjSrovnejDen0(P) {
        if (!P || rjVlastni) return false;
        const dnes = rjHerniDen();
        if (!(cislo(P.den0) > 0) || !(dnes > cislo(P.den0)) || rjDen0Zacal(P)) return false;
        P.den0 = dnes;
        return true;
    }

    function rjPlanDobehl(P) {
        if (!P || rjVlastni || !P.sloty || !Array.isArray(P.vetve)) return false;
        const dnes = rjHerniDen(), d0 = cislo(P.den0);
        if (!(dnes > 0) || !(d0 > 0)) return false;
        if (dnes < d0) return true;
        if (dnes === d0) return false;
        return rjDen0Zacal(P) ? dnes > d0 + rjSt(P).dny - 1 : dnes > d0 + 1;
    }

    function rjZahodDobehly() {
        if (!rjPlanDobehl(rjPlan)) return false;
        rjPlan = rjVychozi();
        rjUloz();
        return true;
    }

    function rjNovyCilDnes(x) {
        if (rjSt().denKroku[x] === 0 && rjHerniDen() > 0) rjPlan.den0 = rjHerniDen();
    }

    function rjDnesniDen(P, st) {
        const dnesHra = rjHerniDen();
        if (cislo(P.den0) > 0 && dnesHra > 0) return Math.min(st.dny, Math.max(0, dnesHra - cislo(P.den0)));
        const M = window.DarkElfUtils.MapAPI;

        const me = M.getMe && M.getMe();
        const ja = me && me.id ? String(me.id) : null;
        for (let d = 0; d < st.dny; d++) {
            const cile = st.den[d].filter(x => P.sloty[x] && P.sloty[x].zem && P.sloty[x].zem !== RJ_VLASTNI_ZEM);
            if (!cile.length || !ja) return d;
            if (!cile.every(x => { const z = M.getCountry(P.sloty[x].zem); return z && String(z.id_hrac) === ja; })) return d;
        }
        return st.dny;
    }

    function rjStavOdeslani(P, dnes) {
        if (!rjOdeslane || rjVlastni) return null;
        const zeme = new Set();
        P.zdroje.forEach(z => { if (z.zem) zeme.add(String(z.zem)); });
        Object.keys(P.sloty).forEach(x => { const z = P.sloty[x].zem; if (z && z !== RJ_VLASTNI_ZEM) zeme.add(String(z)); });
        const out = {};
        zeme.forEach(L => rjKrokyZeZeme(P, L).forEach(k => {
            const a = rjOdeslane.find(u => u.odkudId === +L && u.zemeId === +k.cil && u.typ === k.typ) || null;
            const o = out[k.x] = out[k.x] || { den: k.den, utok: undefined, presuny: [] };
            if (k.typ === 4) o.utok = a; else o.presuny.push(a);
        }));
        return { kroky: out, dnes: dnes != null ? dnes : rjDnesniDen(P, rjSt(P)) };
    }

    function rjVyplnovac() {
        const T = [1, 2, 3].map(i => document.querySelector('input[name="T' + i + '"]'));
        const zdrojEl = document.querySelector('input[name="id_zeme_zdroj"]');
        if (T.some(t => !t) || !zdrojEl || document.getElementById('rj-vyplnit')) return;
        rjPlan = rjNactiPlan();
        if (rjZahodDobehly()) return;
        if (rjPosunNaDnes(rjPlan) | rjSrovnejDen0(rjPlan)) rjUloz();
        const kroky = rjKrokyZeZeme(rjPlan, zdrojEl.value);
        if (!kroky.length) return;
        const vyber = (n) => document.querySelector('select[name="' + n + '"]');
        const cil = vyber('cil'), typ = vyber('typ'), hero = vyber('hero');
        const rytir = document.querySelector('input[name="buy_knight"]');

        const doma = T.map(t => {
            const tr = t.closest('tr'), nad = tr && tr.previousElementSibling, b = nad && nad.querySelector('big.rd');
            return b ? cislo(b.textContent) : null;
        });
        const vse = doma.map(n => n || 0);
        const odeslane = rjOdeslaneUtoky();
        const hrdinaId = () => {
            if (!hero) return null;
            const o = Array.from(hero.options).filter(op => op.value);
            const muj = o.find(op => op.value === String(rjPlan.hrdina));
            return (muj || o[0] || {}).value || null;
        };
        const nastav = (el, val) => {
            if (!el) return;
            el.value = val;
            ['input', 'keyup', 'change'].forEach(t => el.dispatchEvent(new Event(t, { bubbles: true })));
        };

        const shody = Array.from(document.querySelectorAll('td')).filter(td => /dorazí do cíle/.test(td.textContent || ''));
        const dorazi = shody.find(td => !shody.some(o => o !== td && td.contains(o))) || null;
        const odkaz = document.querySelector('a[href^="attacks_list.asp"]');
        const kotva = (dorazi && dorazi.closest('tr')) || (odkaz && odkaz.closest('tr')) || null;
        const vTabulce = !!(kotva && kotva.parentNode);

        const BUNKA = 'text-align:left; font-size:11px; line-height:1.35; padding:3px 6px; white-space:normal;'
            + ' font-weight:bold !important; color:#ffcc00 !important;';

        const novyKrok = () => {
            if (!vTabulce) {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'butt_sml rj-krok';
                b.style.cssText = 'display:block; width:100%; box-sizing:border-box; margin:2px 0;' + BUNKA;
                return { radek: b, prvek: b };
            }
            const tr = document.createElement('tr'), td = document.createElement('td');
            td.colSpan = 2;
            td.className = 'br2 rj-krok';
            td.setAttribute('role', 'button');
            td.style.cssText = BUNKA;
            tr.appendChild(td);
            return { radek: tr, prvek: td };
        };

        const radky = [];
        const hlavicka = '<b style="color:#ffcc00;">Rozjezd ⇶</b> <span style="color:#999;">klik vyplní formulář — odeslat pak sám</span>';
        const tlacitka = [];
        kroky.forEach(k => {
            const opt = cil && Array.from(cil.options).find(o => o.value === String(k.cil));
            const t = k.t || vse;
            const jmeno = opt ? opt.textContent.trim() : rjJmeno(k.cil) || ('zem ' + k.cil);

            const poslano = odeslane.find(o => o.typ === k.typ && o.jmeno === jmeno.toLowerCase());
            const malo = !poslano && k.t && k.t.some((n, i) => doma[i] != null && n > doma[i]);
            const bezHrdiny = !poslano && k.h && !hrdinaId();
            const { radek, prvek: b } = novyKrok();
            if (!opt) { b.setAttribute('aria-disabled', 'true'); if (b.tagName === 'BUTTON') b.disabled = true; }
            b.style.cursor = opt ? 'pointer' : 'not-allowed';
            b.style.opacity = !opt ? '.45' : '';
            b.innerHTML = (poslano ? '<span style="color:#55dd55;">✓</span> ' : '')
                + `${k.x} ${rjEsc(jmeno)} · ${k.co} ${rjTri(t)}`
                + (k.h ? ' H' : '') + (k.r ? ' R' : '')
                + (k.den ? ` (${RJ_DNY[k.den].toLowerCase()})` : '')
                + (poslano ? ` · odesláno${poslano.sila != null ? ' ' + poslano.sila : ''}` : '')
                + (!opt ? ' <span style="color:#ff6666;">— cíl není v nabídce</span>' : '')
                + (malo ? ' <span style="color:#ffaa33;">— v zemi je jen ' + rjTri(doma) + '</span>' : '')
                + (bezHrdiny ? ' <span style="color:#ffaa33;">— hrdina tu není</span>' : '');
            b.title = !opt ? 'Cíl není mezi zeměmi, kam jde z téhle země poslat vojsko (soused nebo volný průchod)'
                : poslano ? 'Tenhle útok už odešel (je v seznamu útoků). Klik ho vyplní znovu.'
                : k.t ? 'Vyplní jednotky, rytíře, hrdinu, cíl a typ akce podle plánu Rozjezdu — odeslat pak sám'
                : 'Útok celým vojskem, které v zemi je (' + rjTri(vse) + ')';
            if (opt) b.addEventListener('click', () => {
                T.forEach((el, i) => nastav(el, String(t[i])));
                if (rytir) { rytir.checked = k.typ === 4 && !!k.r; rytir.dispatchEvent(new Event('change', { bubbles: true })); }
                if (hero) nastav(hero, k.typ === 4 && k.h ? (hrdinaId() || '') : '');
                nastav(cil, String(k.cil));
                nastav(typ, String(k.typ));
                tlacitka.forEach(x => { x.style.outline = ''; });
                b.style.outline = '1px solid #ffcc00';
            });
            if (!radky.length) radek.id = 'rj-vyplnit';
            tlacitka.push(b);
            radky.push(radek);
        });
        if (vTabulce) {
            radky.forEach(r => kotva.parentNode.insertBefore(r, kotva));
            return;
        }
        const panel = document.createElement('div');
        if (radky[0]) radky[0].removeAttribute('id');
        panel.id = 'rj-vyplnit';
        panel.style.cssText = 'margin:6px 0 4px 0; text-align:center; font:11px Arial,sans-serif;';
        panel.innerHTML = '<div style="margin-bottom:2px;">' + hlavicka + '</div>';
        radky.forEach(r => panel.appendChild(r));
        const odeslat = document.querySelector('input[name="odeslat"]');
        const tab = odeslat && odeslat.closest('table');
        if (tab && tab.parentNode) tab.parentNode.insertBefore(panel, tab.nextSibling);
        else {
            const t1 = T[0].closest('table');
            if (t1 && t1.parentNode) t1.parentNode.insertBefore(panel, t1);
            else document.body.appendChild(panel);
        }
    }

    window.addEventListener('pagehide', () => rjZavri(false));

    if (jeMapa) {
        window.__deRozjezd = {
            otevri: () => rjOtevri(),

            obnov: () => { if (rjKoren && rjPlan && !rjSbaleno()) { rjPlan = rjNactiPlan(); rjPostav(); rjNactiOdeslane(); } }
        };
        if (rjZnovuOtevrit()) rjOtevri();
        return;
    }

    if (jeVojsko) { rjVyplnovac(); return; }

    (function rjTlacitko() {
        const telo = parentTr.parentElement;
        if (!telo) return;
        const b = document.createElement('span');
        b.textContent = 'Rozjezd ⇶';
        b.title = 'Plán rozjezdu — dobývání neutrálek na dnes, zítra a pozítří z jedné i víc tvých zemí, s přeposílkami';
        b.style.cssText = 'cursor:pointer; color:#88ccff; border:1px solid #446; padding:2px 10px; border-radius:3px;'
            + ' background:rgba(0,0,0,0.5); font-weight:bold; white-space:nowrap;';
        b.addEventListener('click', () => { const h = rjHostitel(); if (h) h.otevri(); else rjOtevri(); });
        const tr = document.createElement('tr');
        tr.id = 'rj-radek';
        const td = document.createElement('td');
        td.colSpan = targetTd.colSpan || 2;
        td.style.cssText = 'text-align:center; padding:4px 0;';
        td.appendChild(b);
        tr.appendChild(td);
        telo.appendChild(tr);
        const naKonec = () => { if (telo.lastElementChild !== tr) telo.appendChild(tr); };
        const pozor = new MutationObserver(naKonec);
        pozor.observe(telo, { childList: true });
        setTimeout(() => pozor.disconnect(), 15000);

        if (!rjHostitel() && rjZnovuOtevrit()) rjOtevri();
    })();
})();
