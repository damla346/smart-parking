/**
 * ★ SMART PARKING MANAGEMENT SYSTEM — ANA UYGULAMA MANTIĞI
 * Şartname Md. 35 & YOL_HARITASI §3
 * Esra'nın Frontend Teslimatı (HTML + CSS + JavaScript)
 */

(function () {
  'use strict';

  // State ve referanslar
  let currentActiveTab = 'dashboard';
  let selectedFloorLevel = 1;
  let activeSlotFilter = 'all';
  let sessionSearchQuery = '';
  let sessionStatusFilter = 'all';
  let appStarted = false;
  let bannerDismissed = false;
  let lastKnownConnStatus = null;
  let reportLoadedOnce = false;

  function startApp() {
    if (appStarted) return;
    appStarted = true;

    initClock();
    initTabs();
    initConnectionBanner();
    initDashboardControls();
    initSimulationToggle();
    initFloorPlanControls();
    initAnprControls();
    initTariffSimulator();
    initSessionsControls();
    initReportsControls();
    initModals();
    updateConnectionBadge();
    updateConnectionBanner();

    // Store değişikliklerini dinle
    if (window.ParkingStore && typeof window.ParkingStore.subscribe === 'function') {
      window.ParkingStore.subscribe((payload) => {
        handleStoreUpdate(payload);
      });
    }

    // İlk çizimi yap
    renderAll();
  }

  // DOM hazır olduğunda güvenle başlat
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startApp);
  } else {
    startApp();
  }
  window.addEventListener('load', startApp);

  /* ==========================================================================
     1. SAAT VE ÜST BAR
     ========================================================================== */

  function initClock() {
    const clockEl = document.getElementById('live-clock');
    if (!clockEl) return;

    function update() {
      const now = new Date();
      const options = {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      };
      clockEl.textContent = now.toLocaleDateString('tr-TR', options);
    }
    update();
    setInterval(update, 1000);
  }

  function initConnectionBanner() {
    const retryBtn = document.getElementById('btn-retry-connection');
    const dismissBtn = document.getElementById('btn-dismiss-banner');

    if (retryBtn) {
      retryBtn.addEventListener('click', () => {
        if (window.ParkingStore && typeof window.ParkingStore.reconnectNow === 'function') {
          window.ParkingStore.reconnectNow();
          showToast('Gateway bağlantısı yeniden deneniyor...', 'info');
        }
      });
    }

    if (dismissBtn) {
      dismissBtn.addEventListener('click', () => {
        bannerDismissed = true;
        const banner = document.getElementById('connection-alert-banner');
        if (banner) banner.classList.add('hidden');
      });
    }
  }

  function updateConnectionBanner(payload) {
    const banner = document.getElementById('connection-alert-banner');
    const iconEl = document.getElementById('connection-banner-icon');
    const textEl = document.getElementById('connection-banner-text');
    const retryBtn = document.getElementById('btn-retry-connection');
    if (!banner || !textEl) return;

    const status = payload ? payload.status : (window.ParkingStore ? window.ParkingStore.connectionStatus : 'simulated');

    // Canlı bağlantı kopup simülasyona düştüyse kapatılmış olsa bile uyarıyı yeniden aç
    if (lastKnownConnStatus && lastKnownConnStatus.startsWith('connected_') && status === 'simulated') {
      bannerDismissed = false;
      showToast('Gateway bağlantısı kesildi, yerel simülasyon moduna geçildi.', 'danger');
    }
    lastKnownConnStatus = status;

    if (status === 'connected_gateway' || status === 'connected_mock') {
      banner.classList.add('hidden');
      bannerDismissed = false;
      return;
    }

    if (bannerDismissed) {
      banner.classList.add('hidden');
      return;
    }

    banner.classList.remove('hidden', 'banner-warning', 'banner-offline');

    if (status === 'waiting_gateway' || status === 'waiting_mock') {
      banner.classList.add('banner-warning');
      if (iconEl) iconEl.textContent = '⏳';
      const port = status.includes('gateway') ? '8000' : '8100';
      textEl.innerHTML = `<strong>Gateway (${port}) bağlı, veri bekleniyor.</strong> Canlı yayın akışı geldiğinde ekran otomatik güncellenecek.`;
      if (retryBtn) retryBtn.classList.add('hidden');
    } else {
      banner.classList.add('banner-offline');
      if (iconEl) iconEl.textContent = '⚠️';
      textEl.innerHTML = `<strong>Gateway kapalı veya ulaşılamıyor.</strong> Şu an yerel simülasyon modundasınız; gerçek kayıtlar için gateway servisinin (port 8000) açık olması gerekir.`;
      if (retryBtn) retryBtn.classList.remove('hidden');
    }
  }

  function initDashboardControls() {
    const btnShuffle = document.getElementById('btn-shuffle-occupancy');
    if (btnShuffle) {
      btnShuffle.addEventListener('click', () => {
        if (window.ParkingStore && typeof window.ParkingStore.resetSimulationState === 'function') {
          window.ParkingStore.resetSimulationState();
          const occ = window.ParkingStore.getOccupancy();
          showToast(`Otopark yeni bir rastgele dağılımla yenilendi: ${occ.occupied} Dolu (%${occ.occupancy_percent})`, 'info');
        }
      });
    }
  }

  function initSimulationToggle() {
    const toggleBtn = document.getElementById('toggle-traffic');
    const toggleSwitch = document.getElementById('toggle-switch');
    if (!toggleBtn || !toggleSwitch) return;

    toggleBtn.addEventListener('click', () => {
      const isActive = toggleSwitch.classList.toggle('active');
      toggleBtn.classList.toggle('active', isActive);
      const running = window.ParkingStore.toggleAutoTraffic(isActive);

      if (running) {
        showToast('Canlı trafik simülasyonu başlatıldı (Her 3 sn araç akışı)', 'info');
      } else {
        showToast('Trafik simülasyonu durduruldu', 'info');
      }
    });
  }

  /* ==========================================================================
     2. SEKME (TAB) YÖNETİMİ
     ========================================================================== */

  function initTabs() {
    const tabs = document.querySelectorAll('.nav-tab');
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.tab;
        switchTab(target);
      });
    });
  }

  function switchTab(tabId) {
    currentActiveTab = tabId;

    document.querySelectorAll('.nav-tab').forEach((t) => {
      t.classList.toggle('active', t.dataset.tab === tabId);
    });

    document.querySelectorAll('.tab-pane').forEach((p) => {
      p.classList.toggle('active', p.id === `pane-${tabId}`);
    });

    // Sekmeye özel tazelemeler
    if (tabId === 'floorplan') {
      if (window.ParkingStore && typeof window.ParkingStore.fetchFloors === 'function' && window.ParkingStore.isConnected()) {
        window.ParkingStore.fetchFloors();
      }
      renderFloorPlan();
    }
    if (tabId === 'sessions') {
      if (window.ParkingStore && typeof window.ParkingStore.fetchSessions === 'function') {
        window.ParkingStore.fetchSessions({ plate: sessionSearchQuery });
      }
      renderSessionsTable();
    }
    if (tabId === 'tariffs') {
      if (window.ParkingStore && typeof window.ParkingStore.fetchTariffs === 'function' && window.ParkingStore.isConnected()) {
        window.ParkingStore.fetchTariffs();
      }
      renderTariffSchedule();
      updateTariffSimulation();
    }
    if (tabId === 'reports') {
      if (!reportLoadedOnce || (window.ParkingStore && window.ParkingStore.isConnected())) {
        loadReport();
      }
    }
  }

  /* ==========================================================================
     3. DASHBOARD (GENEL BAKIŞ) RENDER
     ========================================================================== */

  function renderDashboard() {
    if (!window.ParkingStore) return;
    const occ = window.ParkingStore.getOccupancy();

    // İstatistik Değerleri (Ciro kaldırıldı, 4 temel metrik)
    setText('stat-total', occ.total);
    setText('stat-occupied', occ.occupied);
    setText('stat-free', occ.free);
    setText('stat-rate', `%${occ.occupancy_percent}`);

    // Gauge bar
    const gaugeFill = document.getElementById('dashboard-gauge-fill');
    if (gaugeFill) {
      gaugeFill.style.width = `${occ.occupancy_percent}%`;
    }

    // Katlar İlerleme Kartları (Düzenli & Derli Toplu)
    const floorsContainer = document.getElementById('dashboard-floors-container');
    if (floorsContainer) {
      floorsContainer.innerHTML = occ.by_floor
        .map((f) => {
          const percent = Math.round((f.occupied / f.total) * 100);
          return `
          <div class="floor-progress-card" onclick="window.App.goToFloor(${f.level})">
            <div class="floor-progress-header">
              <span class="floor-name">${f.level}. Kat Durumu</span>
              <span class="floor-counts"><strong>${f.occupied}</strong> / ${f.total} Dolu</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width: ${percent}%;"></div>
            </div>
            <div class="floor-progress-footer">
              <span>Boş: <strong style="color:#059669;">${f.free}</strong></span>
              <span>Doluluk: <strong>%${percent}</strong></span>
            </div>
          </div>
        `;
        })
        .join('');
    }

    // Son Kamera Okumaları Akışı
    renderDashboardRecentLogs();
  }

  function renderDashboardRecentLogs() {
    const container = document.getElementById('dashboard-recent-logs');
    if (!container) return;

    const logs = window.ParkingStore.cameraLogs.slice(0, 5);
    if (logs.length === 0) {
      container.innerHTML = `
        <div class="empty-state compact">
          <div class="empty-state-title">Henüz kamera kaydı yok</div>
          <p class="empty-state-desc">Araç giriş veya çıkışı gerçekleştiğinde son okumalar burada listelenir.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = logs
      .map((log) => {
        const isEntry = log.type === 'entry';
        const isError = log.type === 'error';
        const saat = new Date(log.timestamp).toLocaleTimeString('tr-TR');

        let icon = '📤';
        let statusLabel = log.feeTL !== null && log.feeTL !== undefined ? `Çıkış (${log.feeTL} ₺)` : 'Çıkış Yaptı';
        let statusColor = '#e11d48';

        if (isEntry) {
          icon = '📥';
          statusLabel = 'Giriş Yaptı';
          statusColor = '#059669';
        } else if (isError) {
          icon = '⚠️';
          statusLabel = 'Okuma Hatası';
          statusColor = '#d97706';
        }

        const plateHtml = isError
          ? '<span style="font-family:monospace; font-size:12px; font-weight:700; color:#e11d48;">OKUNAMADI</span>'
          : log.plate && log.plate !== '—'
            ? window.ANPR.renderPlateBadge(log.plate, { size: 'sm' })
            : '<span style="font-family:monospace; color:#94a3b8;">—</span>';

        return `
        <div class="recent-log-item">
          <div class="recent-log-left">
            <span style="font-size:18px;">${icon}</span>
            <div class="recent-log-plate-wrap">
              ${plateHtml}
              <span class="recent-log-slot">Slot: <strong>${log.slotCode || '—'}</strong></span>
            </div>
          </div>
          <div class="recent-log-right">
            <div style="font-size:11px; font-weight:600; color:${statusColor};">
              ${statusLabel}
            </div>
            <div style="font-size:10px; color:#64748b;">${saat}</div>
          </div>
        </div>
      `;
      })
      .join('');
  }

  /* ==========================================================================
     4. KAT VE SLOT PLANI (FLOOR PLAN)
     ========================================================================== */

  function initFloorPlanControls() {
    // Kat Seçici Butonlar
    const floorBtns = document.querySelectorAll('.floor-tab-btn');
    floorBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        floorBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        selectedFloorLevel = parseInt(btn.dataset.floor, 10);
        renderFloorPlan();
      });
    });

    // Filtre Butonları
    const filterBtns = document.querySelectorAll('.filter-btn');
    filterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        filterBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        activeSlotFilter = btn.dataset.filter;
        renderFloorPlan();
      });
    });

    const resetFilterBtn = document.getElementById('btn-reset-slot-filter');
    if (resetFilterBtn) {
      resetFilterBtn.addEventListener('click', () => {
        activeSlotFilter = 'all';
        filterBtns.forEach((b) => b.classList.toggle('active', b.dataset.filter === 'all'));
        renderFloorPlan();
      });
    }
  }

  function renderFloorPlan() {
    const containerTop = document.getElementById('slots-row-top');
    const containerBottom = document.getElementById('slots-row-bottom');
    const laneDivider = document.querySelector('.driving-lane-divider');
    const emptyState = document.getElementById('floorplan-empty-state');
    if (!containerTop || !containerBottom) return;

    const floor = window.ParkingStore.floors.find((f) => f.level === selectedFloorLevel);
    if (!floor) return;

    // "Tüm Slotlar (N)" etiketini gerçek slot sayısıyla güncelle
    const allFilterBtn = document.querySelector('.filter-btn[data-filter="all"]');
    if (allFilterBtn) {
      allFilterBtn.textContent = `Tüm Slotlar (${floor.slots.length})`;
    }

    // Filtre uygula
    let filteredSlots = floor.slots;
    if (activeSlotFilter === 'free') {
      filteredSlots = floor.slots.filter((s) => s.status === 'free');
    } else if (activeSlotFilter === 'occupied') {
      filteredSlots = floor.slots.filter((s) => s.status === 'occupied');
    } else if (activeSlotFilter !== 'all') {
      filteredSlots = floor.slots.filter((s) => s.type === activeSlotFilter);
    }

    if (filteredSlots.length === 0) {
      containerTop.innerHTML = '';
      containerBottom.innerHTML = '';
      if (laneDivider) laneDivider.classList.add('hidden');
      if (emptyState) emptyState.classList.remove('hidden');
    } else {
      if (laneDivider) laneDivider.classList.remove('hidden');
      if (emptyState) emptyState.classList.add('hidden');

      // İki sıraya böl
      const topSlots = filteredSlots.filter((_, idx) => idx % 2 === 0);
      const bottomSlots = filteredSlots.filter((_, idx) => idx % 2 === 1);

      containerTop.innerHTML = topSlots.map((s) => renderSlotCard(s)).join('');
      containerBottom.innerHTML = bottomSlots.map((s) => renderSlotCard(s)).join('');
    }

    // Kat başlığı ve doluluk özeti
    const occupiedCount = floor.slots.filter((s) => s.status === 'occupied').length;
    setText('floorplan-current-title', `${floor.level}. Kat Yerleşim Planı`);
    setText('floorplan-current-summary', `${occupiedCount} / ${floor.slots.length} Dolu (Boş: ${floor.slots.length - occupiedCount})`);
  }

  function renderSlotCard(slot) {
    const isOccupied = slot.status === 'occupied';
    let typeIcon = '🚗';
    let typeClass = 'standard';

    if (slot.type === 'disabled') {
      typeIcon = '♿';
      typeClass = 'disabled';
    } else if (slot.type === 'ev') {
      typeIcon = '⚡';
      typeClass = 'ev';
    } else if (slot.type === 'large') {
      typeIcon = '🚙';
      typeClass = 'large';
    }

    // Geçen süre
    let timeText = 'Müsait';
    if (isOccupied) {
      if (slot.entry_at) {
        const minutes = window.TariffEngine.sureDakika(slot.entry_at, new Date());
        timeText = window.TariffEngine.formatSure(minutes);
      } else {
        timeText = 'Park Halinde';
      }
    }

    return `
      <div id="slot-card-${slot.code}" data-slot-code="${slot.code}" class="slot-bay status-${slot.status}" onclick="window.App.openSlotModal('${slot.code}')">
        <div class="slot-top-row">
          <span class="slot-code">${slot.code}</span>
          <span class="slot-type-icon ${typeClass}" title="${slot.type.toUpperCase()}">${typeIcon}</span>
        </div>
        <div class="slot-middle">
          ${isOccupied
        ? `
              <div class="car-silhouette" style="color:${typeClass === 'ev' ? '#06b6d4' : '#f43f5e'}">🚘</div>
              <div style="margin-top:4px;">${window.ANPR.renderPlateBadge(slot.plate, { size: 'sm' })}</div>
            `
        : `<span class="free-indicator">BOŞ</span>`
      }
        </div>
        <div class="slot-bottom-row">
          <span>${isOccupied ? 'Kalış' : 'Durum'}</span>
          <span class="slot-time">${timeText}</span>
        </div>
      </div>
    `;
  }

  /* ==========================================================================
     5. PLAKA TANIMA (ANPR) SİMÜLASYONU
     ========================================================================== */

  function initAnprControls() {
    const inputPlate = document.getElementById('anpr-manual-plate');
    const platePreview = document.getElementById('anpr-plate-preview');
    const btnRandomEntry = document.getElementById('btn-random-entry');
    const btnRandomExit = document.getElementById('btn-random-exit');
    const btnManualEntry = document.getElementById('btn-manual-entry');
    const btnManualExit = document.getElementById('btn-manual-exit');
    const btnSimulateError = document.getElementById('btn-simulate-error');

    // Plaka yazıldıkça önizlemeyi güncelle
    if (inputPlate && platePreview) {
      inputPlate.addEventListener('input', (e) => {
        const val = e.target.value.toUpperCase();
        inputPlate.value = val;
        platePreview.innerHTML = window.ANPR.renderPlateBadge(val || '34ABC123', { size: 'lg' });
        clearAnprError();
      });
    }

    // Rastgele Giriş
    if (btnRandomEntry) {
      btnRandomEntry.addEventListener('click', async () => {
        clearAnprError();
        try {
          btnRandomEntry.disabled = true;
          const result = await window.ParkingStore.simulateRandomEntry();
          updateCameraPreview(result.slot.plate, 'entry', result.slot.code);
          showToast(`Plaka Tanındı: ${window.ANPR.formatPlaka(result.slot.plate)} ➔ Slot: ${result.slot.code}`, 'success');
        } catch (err) {
          const msg = formatRequestError(err);
          showAnprError(msg);
          showToast(msg, 'danger');
        } finally {
          btnRandomEntry.disabled = false;
        }
      });
    }

    // Rastgele Çıkış
    if (btnRandomExit) {
      btnRandomExit.addEventListener('click', async () => {
        clearAnprError();
        try {
          btnRandomExit.disabled = true;
          const breakdown = await window.ParkingStore.simulateRandomExit();
          updateCameraPreview(breakdown.plate, 'exit', breakdown.slot_code);
          openReceiptModal(breakdown);
        } catch (err) {
          const msg = formatRequestError(err);
          showAnprError(msg);
          showToast(msg, 'danger');
        } finally {
          btnRandomExit.disabled = false;
        }
      });
    }

    // Manuel Giriş (REST POST /entry)
    if (btnManualEntry && inputPlate) {
      btnManualEntry.addEventListener('click', async () => {
        clearAnprError();
        const plaka = inputPlate.value.trim();
        if (!plaka) {
          const msg = 'Lütfen önce bir plaka yazın.';
          showAnprError(msg);
          showToast(msg, 'danger');
          return;
        }
        try {
          btnManualEntry.disabled = true;
          const result = await window.ParkingStore.vehicleEntry(plaka);
          inputPlate.value = '';
          updateCameraPreview(result.slot.plate, 'entry', result.slot.code);
          showToast(`Giriş Başarılı: ${window.ANPR.formatPlaka(result.slot.plate)} ➔ Slot: ${result.slot.code}`, 'success');
        } catch (err) {
          const msg = formatRequestError(err);
          showAnprError(msg);
          showToast(msg, 'danger');
        } finally {
          btnManualEntry.disabled = false;
        }
      });
    }

    // Manuel Çıkış (REST POST /exit)
    if (btnManualExit && inputPlate) {
      btnManualExit.addEventListener('click', async () => {
        clearAnprError();
        const plaka = inputPlate.value.trim();
        if (!plaka) {
          const msg = 'Lütfen önce bir plaka yazın.';
          showAnprError(msg);
          showToast(msg, 'danger');
          return;
        }
        try {
          btnManualExit.disabled = true;
          const breakdown = await window.ParkingStore.vehicleExit(plaka);
          inputPlate.value = '';
          updateCameraPreview(breakdown.plate, 'exit', breakdown.slot_code);
          openReceiptModal(breakdown);
        } catch (err) {
          const msg = formatRequestError(err);
          showAnprError(msg);
          showToast(msg, 'danger');
        } finally {
          btnManualExit.disabled = false;
        }
      });
    }

    // Hata Senaryosu (Okunamayan Plaka)
    if (btnSimulateError) {
      btnSimulateError.addEventListener('click', () => {
        updateCameraPreview('?? *** ??', 'error', '—', 0.28);
        window.ParkingStore.addCameraLog({
          type: 'error',
          plate: '?? *** ??',
          slotCode: '—',
          timestamp: new Date().toISOString(),
          confidence: '0.28',
          message: 'anpr.read_failed: Çamurlu veya aşınmış plaka, optik doğrulama başarısız.',
        });
        showToast('ANPR Uyarısı: Plaka net okunamadı (Düşük Güvenilirlik %28)', 'danger');
        renderAnprLogTable();
      });
    }
  }

  function updateCameraPreview(plate, statusType = 'entry', slotCode = '', confidence = null) {
    const platePreview = document.getElementById('anpr-plate-preview');
    if (platePreview && plate) {
      platePreview.innerHTML = window.ANPR.renderPlateBadge(plate, { size: 'lg' });
    }
    const hudStatus = document.querySelector('.hud-overlay-status');
    if (hudStatus) {
      const confVal = confidence ? Math.round(confidence * 100) : (94 + Math.floor(Math.random() * 6));
      const actionText = statusType === 'entry' ? 'GİRİŞ ONAYLANDI' : statusType === 'exit' ? 'ÇIKIŞ ONAYLANDI' : 'HATA: OKUNAMADI';
      const color = statusType === 'entry' ? '#10b981' : statusType === 'exit' ? '#3b82f6' : '#ef4444';
      hudStatus.innerHTML = `
        GÜVEN: %${confVal}<br>
        DURUM: <span style="color:${color}; font-weight:700;">${actionText}</span>
        ${slotCode ? `<br>SLOT: <strong style="color:#f43f5e;">${slotCode}</strong>` : ''}
      `;
    }
    flashCameraTarget(statusType === 'error' ? 'error' : 'success');
  }

  function flashCameraTarget(type) {
    const target = document.querySelector('.viewfinder-target');
    if (!target) return;
    target.style.transition = 'all 0.15s ease';
    target.style.transform = 'scale(1.05)';
    if (type === 'error') {
      target.style.borderColor = '#ef4444';
    } else {
      target.style.borderColor = '#10b981';
    }
    setTimeout(() => {
      target.style.transform = 'scale(1)';
      target.style.borderColor = '';
    }, 280);
  }

  function renderAnprLogTable() {
    const tbody = document.getElementById('anpr-log-table-body');
    if (!tbody) return;

    const logs = window.ParkingStore.cameraLogs;
    if (logs.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="5">
            <div class="empty-state compact">
              <div class="empty-state-title">Henüz kamera olayı kaydedilmedi</div>
              <p class="empty-state-desc">Giriş, çıkış veya okuma hatası oluştuğunda kayıtlar burada görünür.</p>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = logs
      .map((log) => {
        const isEntry = log.type === 'entry';
        const isError = log.type === 'error';
        const saat = new Date(log.timestamp).toLocaleTimeString('tr-TR');

        return `
        <tr>
          <td>${saat}</td>
          <td>
            <span class="status-tag ${isEntry ? 'active' : isError ? 'closed' : 'active'}" style="${isError ? 'background:rgba(244,63,94,0.15); color:#f43f5e;' : ''
          }">
              ${isEntry ? 'Giriş Kapısı' : isError ? 'Hata / Red' : 'Çıkış Kapısı'}
            </span>
          </td>
          <td>${isError ? '<span style="font-family:monospace; color:#f43f5e;">OKUNAMADI</span>' : window.ANPR.renderPlateBadge(log.plate, { size: 'sm' })}</td>
          <td style="font-family:monospace;">${log.slotCode}</td>
          <td>
            <span style="font-size:11px; color:#10b981; font-weight:600;">%${Math.round(parseFloat(log.confidence) * 100)}</span>
            <span style="font-size:11px; color:#94a3b8; margin-left:6px;">${log.message}</span>
          </td>
        </tr>
      `;
      })
      .join('');
  }

  /* ==========================================================================
     6. KADEMELİ TARİFE VE İNTERAKTİF HESAPLAMA KONSOLU
     ========================================================================== */

  function initTariffSimulator() {
    const slider = document.getElementById('calc-slider');
    const inputHours = document.getElementById('calc-input-hours');
    const inputMins = document.getElementById('calc-input-mins');
    const presets = document.querySelectorAll('.preset-chip');

    // Sürgü değiştiğinde
    if (slider) {
      slider.addEventListener('input', (e) => {
        const totalMin = parseInt(e.target.value, 10);
        syncTimeInputs(totalMin);
        updateTariffSimulation(totalMin);
      });
    }

    // Saat kutusu değiştiğinde
    if (inputHours) {
      inputHours.addEventListener('input', () => {
        const h = Math.max(0, parseInt(inputHours.value, 10) || 0);
        const m = Math.max(0, Math.min(59, parseInt(inputMins ? inputMins.value : 0, 10) || 0));
        const total = Math.min(1440, h * 60 + m);
        if (slider) slider.value = total;
        updateTariffSimulation(total);
      });
    }

    // Dakika kutusu değiştiğinde
    if (inputMins) {
      inputMins.addEventListener('input', () => {
        const h = Math.max(0, parseInt(inputHours ? inputHours.value : 0, 10) || 0);
        const m = Math.max(0, Math.min(59, parseInt(inputMins.value, 10) || 0));
        const total = Math.min(1440, h * 60 + m);
        if (slider) slider.value = total;
        updateTariffSimulation(total);
      });
    }

    // Hızlı seçim butonları
    presets.forEach((chip) => {
      chip.addEventListener('click', () => {
        presets.forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        const minutes = parseInt(chip.dataset.minutes, 10);
        if (slider) slider.value = minutes;
        syncTimeInputs(minutes);
        updateTariffSimulation(minutes);
      });
    });

    // Başlangıç değeri: 94 dakika (1 sa 34 dk)
    renderTariffSchedule();
    syncTimeInputs(94);
    updateTariffSimulation(94);
  }

  function renderTariffSchedule() {
    const tbody = document.getElementById('tariff-schedule-tbody');
    const sourceBadge = document.getElementById('tariff-source-badge');
    if (!tbody || !window.ParkingStore) return;

    const rules = [...(window.ParkingStore.tariffs || [])].sort((a, b) => a.from_min - b.from_min);

    if (sourceBadge) {
      if (window.ParkingStore.tariffsSource === 'live') {
        sourceBadge.textContent = 'Canlı Tarife (DB)';
        sourceBadge.title = 'Kademeler gerçek sunucudan (GET /tariffs) yüklendi';
      } else {
        sourceBadge.textContent = 'Varsayılan Tarife';
        sourceBadge.title = 'Sunucu kapalı olduğu için varsayılan sözleşme tarifesi kullanılıyor';
      }
    }

    if (rules.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#64748b; padding:16px;">Tanımlı tarife kademesi bulunamadı.</td></tr>';
      return;
    }

    const badgeClasses = ['badge-tier-free', 'badge-tier-1', 'badge-tier-2', 'badge-tier-3'];
    const priceColors = ['#059669', '#f43f5e', '#8b5cf6', '#d97706'];

    tbody.innerHTML = rules
      .map((rule, idx) => {
        const isFree = rule.price_per_min_cents === 0;
        const badgeCls = isFree ? 'badge-tier-free' : badgeClasses[Math.min(idx, badgeClasses.length - 1)];
        const priceColor = isFree ? '#059669' : priceColors[Math.min(idx, priceColors.length - 1)];
        const rangeMain =
          rule.to_min === null || rule.to_min === undefined
            ? `${rule.from_min}+ dk`
            : `${rule.from_min} - ${rule.to_min} dk`;

        let rangeHint = '';
        if (rule.to_min === null || rule.to_min === undefined) {
          rangeHint = rule.from_min >= 60 ? `(${Math.round(rule.from_min / 60)} Saat ve üzeri)` : '';
        } else if (rule.to_min >= 120) {
          rangeHint = rule.from_min >= 60
            ? `(${Math.round(rule.from_min / 60)} - ${Math.round(rule.to_min / 60)} Saat)`
            : `(${Math.round(rule.to_min / 60)} Saate kadar)`;
        }

        const perMinTl = (rule.price_per_min_cents / 100).toFixed(2);
        const perHourTl = ((rule.price_per_min_cents * 60) / 100).toFixed(2);

        let desc = 'Kademeli süre tarifesi.';
        if (isFree) {
          desc = `İlk ${rule.to_min || 30} dakika karşılama süresi tamamen ücretsizdir.`;
        } else if (rule.to_min === null || rule.to_min === undefined) {
          desc = 'Uzun süreli ve tam gün konaklamalar için açık uçlu son kademe.';
        } else if (idx === 1) {
          desc = `${rule.from_min}. dakikadan sonraki süreler için standart kısa süreli tarife.`;
        } else {
          desc = `${Math.round(rule.from_min / 60)} saati aşan kalışlar için indirimli tarife.`;
        }

        return `
          <tr>
            <td><span class="tariff-table-badge ${badgeCls}">${idx + 1}. Kademe</span></td>
            <td>
              <strong style="color:#1e1b4b;">${rangeMain}</strong>
              ${rangeHint ? `<span style="font-size:11px; color:#64748b;">${rangeHint}</span>` : ''}
            </td>
            <td>
              ${isFree
            ? '<span style="color:#059669; font-weight:800; font-size:14px;">Ücretsiz</span>'
            : `<strong style="color:${priceColor}; font-size:14px;">${perMinTl} ₺</strong> <span style="font-size:11px; color:#64748b;">/ dk (${rule.price_per_min_cents} kr)</span>`
          }
            </td>
            <td style="color:${isFree ? '#64748b' : '#1e1b4b'}; font-weight:${isFree ? '400' : '600'};">${perHourTl} ₺ / sa</td>
            <td style="font-size:12px; color:#475569;">${desc}</td>
          </tr>
        `;
      })
      .join('');
  }

  function syncTimeInputs(totalMinutes) {
    const inputHours = document.getElementById('calc-input-hours');
    const inputMins = document.getElementById('calc-input-mins');
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    if (inputHours) inputHours.value = hours;
    if (inputMins) inputMins.value = mins;
  }

  function updateTariffSimulation(customMinutes) {
    const slider = document.getElementById('calc-slider');
    const minutes = customMinutes !== undefined ? customMinutes : slider ? parseInt(slider.value, 10) : 94;

    const breakdown = window.TariffEngine.hesaplaDakikadan(minutes, window.ParkingStore.tariffs);

    setText('sim-duration-display', window.TariffEngine.formatSure(minutes));
    setText('sim-total-due', `${breakdown.total_tl} ₺`);

    const tbody = document.getElementById('sim-breakdown-tbody');
    if (!tbody) return;

    if (breakdown.lines.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td><strong>0 - 30 dk (Ücretsiz Dönem)</strong></td>
          <td>${minutes} dk</td>
          <td>0.00 ₺ / dk</td>
          <td style="font-weight:700; color:#059669; text-align:right;">0.00 ₺ (Ücretsiz)</td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = breakdown.lines
      .map((line) => {
        const isFree = line.price_per_min_cents === 0;
        return `
        <tr>
          <td><strong>${line.label}</strong></td>
          <td>${line.minutes} dakika</td>
          <td style="color:#64748b;">${line.price_per_min_tl} ₺ / dk</td>
          <td style="font-weight:700; color:${isFree ? '#059669' : '#0f172a'}; text-align:right;">
            ${isFree ? '0.00 ₺' : `${line.subtotal_tl} ₺`}
          </td>
        </tr>
      `;
      })
      .join('');
  }

  /* ==========================================================================
     7. GİRİŞ-ÇIKIŞ OTURUM KAYITLARI (SESSION LOGS)
     ========================================================================== */

  function initSessionsControls() {
    const searchInput = document.getElementById('session-search-input');
    const statusSelect = document.getElementById('session-status-filter');
    const exportBtn = document.getElementById('btn-export-csv');

    let searchDebounceTimer = null;
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        sessionSearchQuery = e.target.value.trim().toUpperCase();
        renderSessionsTable();
        if (window.ParkingStore && typeof window.ParkingStore.fetchSessions === 'function' && window.ParkingStore.isConnected()) {
          if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
          searchDebounceTimer = setTimeout(() => {
            window.ParkingStore.fetchSessions({ plate: sessionSearchQuery });
          }, 350);
        }
      });
    }

    if (statusSelect) {
      statusSelect.addEventListener('change', (e) => {
        sessionStatusFilter = e.target.value;
        renderSessionsTable();
      });
    }

    if (exportBtn) {
      exportBtn.addEventListener('click', exportSessionsCsv);
    }
  }

function renderSessionsTable() {
  const tbody = document.getElementById('sessions-table-body');
  if (!tbody) return;

  const allSessions = window.ParkingStore.sessions || [];
  let list = allSessions;

  // Filtreleme
  if (sessionStatusFilter !== 'all') {
    list = list.filter((s) => s.status === sessionStatusFilter);
  }
  if (sessionSearchQuery) {
    list = list.filter(
      (s) =>
        (s.plate || '').toUpperCase().includes(sessionSearchQuery) ||
        (s.slot_code || '').toUpperCase().includes(sessionSearchQuery)
    );
  }

  if (list.length === 0) {
    const hasFilter = sessionStatusFilter !== 'all' || Boolean(sessionSearchQuery);
    tbody.innerHTML = `
      <tr>
        <td colspan="8">
          <div class="empty-state compact">
            <div class="empty-state-title">${hasFilter ? 'Aramanızla eşleşen oturum bulunamadı' : 'Henüz oturum kaydı yok'}</div>
            <p class="empty-state-desc">
              ${hasFilter
        ? 'Farklı bir plaka/slot kodu deneyebilir veya filtreyi temizleyebilirsiniz.'
        : 'Araç giriş-çıkışları gerçekleştiğinde kayıtlar burada listelenir.'}
            </p>
            ${hasFilter
        ? '<button class="btn btn-secondary btn-xs" type="button" onclick="window.App.clearSessionFilters()">Filtreyi Temizle</button>'
        : ''}
          </div>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = list
    .map((session) => {
      const isOpen = session.status === 'open';
      const entryDate = new Date(session.entry_at).toLocaleString('tr-TR');
      const exitDate = session.exit_at ? new Date(session.exit_at).toLocaleString('tr-TR') : '—';

      // Süre ve Tutar
      let durationText = '—';
      let feeText = '—';

      if (isOpen) {
        const liveMin = window.TariffEngine.sureDakika(session.entry_at, new Date());
        durationText = window.TariffEngine.formatSure(liveMin);
        const liveFee = window.TariffEngine.hesaplaDakikadan(liveMin, window.ParkingStore.tariffs);
        feeText = `${liveFee.total_tl} ₺ (Canlı)`;
      } else {
        durationText = window.TariffEngine.formatSure(session.duration_min);
        feeText = session.fee_cents !== null ? window.TariffEngine.formatPara(session.fee_cents) : '—';
      }

      return `
        <tr>
          <td>${window.ANPR.renderPlateBadge(session.plate, { size: 'sm' })}</td>
          <td style="font-family:monospace; font-weight:600;">${session.slot_code}</td>
          <td>${entryDate}</td>
          <td>${exitDate}</td>
          <td style="font-family:monospace;">${durationText}</td>
          <td style="font-weight:700; color:${isOpen ? '#60a5fa' : '#10b981'};">${feeText}</td>
          <td>
            <span class="status-tag ${isOpen ? 'active' : 'closed'}">
              ${isOpen ? '● Park Halinde' : '✓ Tamamlandı'}
            </span>
          </td>
          <td>
            ${isOpen
          ? `<button class="btn btn-secondary" style="padding:4px 8px; font-size:11px;" onclick="window.App.exitSessionPlate('${session.plate}')">Çıkış Yap</button>`
          : `<span style="font-size:11px; color:#64748b;">Kapandı</span>`
        }
          </td>
        </tr>
      `;
    })
    .join('');
}

function exportSessionsCsv() {
  const list = window.ParkingStore.sessions;
  if (list.length === 0) {
    showToast('Dışa aktarılacak kayıt yok!', 'danger');
    return;
  }

  const headers = ['ID', 'Plaka', 'Slot Kodu', 'Giris Zamani', 'Cikis Zamani', 'Sure (Dk)', 'Ucret (TL)', 'Durum'];
  const rows = list.map((s) => [
    s.id,
    s.plate,
    s.slot_code,
    s.entry_at,
    s.exit_at || '',
    s.duration_min || '',
    s.fee_cents ? (s.fee_cents / 100).toFixed(2) : '0.00',
    s.status,
  ]);

  let csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');

  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `otopark_oturumlari_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  showToast('Oturum kayıtları CSV dosyası olarak indirildi.', 'success');
}

/* ==========================================================================
   7B. RAPORLAR (GELİR, ORTALAMA SÜRE VE SAATLİK DOLULUK)
   ========================================================================== */

function formatLocalDateInput(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function initReportsControls() {
  const fromInput = document.getElementById('report-from-date');
  const toInput = document.getElementById('report-to-date');
  const fetchBtn = document.getElementById('btn-fetch-report');
  const presetBtns = document.querySelectorAll('.report-preset');
  const demoBtn = document.getElementById('btn-report-load-demo');

  // Varsayılan aralık: son 7 gün
  applyReportPreset('7d', false);

  if (fetchBtn) {
    fetchBtn.addEventListener('click', () => {
      presetBtns.forEach((b) => b.classList.remove('active'));
      loadReport();
    });
  }

  if (fromInput && toInput) {
    [fromInput, toInput].forEach((inp) => {
      inp.addEventListener('change', () => {
        presetBtns.forEach((b) => b.classList.remove('active'));
      });
    });
  }

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      presetBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      applyReportPreset(btn.dataset.range, true);
    });
  });

  if (demoBtn) {
    demoBtn.addEventListener('click', () => {
      presetBtns.forEach((b) => b.classList.toggle('active', b.dataset.range === 'demo'));
      applyReportPreset('demo', true);
    });
  }
}

function applyReportPreset(rangeKey, shouldFetch) {
  const fromInput = document.getElementById('report-from-date');
  const toInput = document.getElementById('report-to-date');
  if (!fromInput || !toInput) return;

  if (rangeKey === 'demo') {
    fromInput.value = '2026-11-03';
    toInput.value = '2026-11-10';
  } else {
    const today = new Date();
    const daysBack = rangeKey === '30d' ? 29 : 6;
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysBack);
    fromInput.value = formatLocalDateInput(start);
    toInput.value = formatLocalDateInput(today);
  }

  if (shouldFetch) {
    loadReport();
  }
}

async function loadReport() {
  const fromInput = document.getElementById('report-from-date');
  const toInput = document.getElementById('report-to-date');
  const loadingEl = document.getElementById('report-loading-state');
  const emptyEl = document.getElementById('report-empty-state');
  const errorEl = document.getElementById('report-error-state');
  const contentEl = document.getElementById('report-content-area');
  const sourceEl = document.getElementById('report-source-badge');

  if (!fromInput || !toInput || !window.ParkingStore) return;

  const fromDate = fromInput.value;
  const toDate = toInput.value;

  if (errorEl) {
    errorEl.classList.add('hidden');
    errorEl.textContent = '';
  }
  if (emptyEl) emptyEl.classList.add('hidden');
  if (contentEl) contentEl.classList.add('hidden');
  if (loadingEl) loadingEl.classList.remove('hidden');

  try {
    const result = await window.ParkingStore.fetchReportSummary({
      fromDate: fromDate,
      toDate: toDate,
      lotId: 1,
      utcOffsetMin: 180,
    });
    reportLoadedOnce = true;

    if (loadingEl) loadingEl.classList.add('hidden');

    if (sourceEl) {
      if (result.source === 'live') {
        sourceEl.innerHTML = '<span class="report-pill live">Canlı Gateway Verisi</span>';
      } else if (result.reason === 'gateway_404') {
        sourceEl.innerHTML = '<span class="report-pill sim">Yerel Simülasyon (Gateway /reports/summary bekleniyor)</span>';
      } else {
        sourceEl.innerHTML = '<span class="report-pill sim">Yerel Simülasyon Verisi</span>';
      }
    }

    renderReport(result.report, fromDate, toDate);
  } catch (err) {
    if (loadingEl) loadingEl.classList.add('hidden');
    const msg = formatRequestError(err);
    if (errorEl) {
      errorEl.textContent = msg;
      errorEl.classList.remove('hidden');
    }
    showToast(msg, 'danger');
  }
}

function renderReport(report, fromDate, toDate) {
  const emptyEl = document.getElementById('report-empty-state');
  const contentEl = document.getElementById('report-content-area');
  if (!report || !contentEl) return;

  const daily = Array.isArray(report.daily) ? report.daily : [];
  const hourly = Array.isArray(report.hourly) ? report.hourly : [];
  const isCompletelyEmpty = (report.closed_sessions || 0) === 0 && daily.length === 0;

  if (isCompletelyEmpty) {
    contentEl.classList.add('hidden');
    if (emptyEl) emptyEl.classList.remove('hidden');
    return;
  }

  if (emptyEl) emptyEl.classList.add('hidden');
  contentEl.classList.remove('hidden');

  // 1. Özet KPI kartları
  const revenueStr = window.TariffEngine
    ? window.TariffEngine.formatPara(report.revenue_cents || 0)
    : `${((report.revenue_cents || 0) / 100).toFixed(2)} ₺`;

  setText('report-stat-revenue', revenueStr);
  setText('report-stat-period', `${formatShortTrDate(fromDate)} – ${formatShortTrDate(toDate)}`);
  setText('report-stat-sessions', String(report.closed_sessions || 0));

  if (report.avg_duration_min !== null && report.avg_duration_min !== undefined) {
    const rounded = Math.round(report.avg_duration_min);
    setText('report-stat-avg-duration', window.TariffEngine ? window.TariffEngine.formatSure(rounded) : `${rounded} dk`);
    setText('report-stat-avg-min', `Ortalama ${report.avg_duration_min} dakika`);
  } else {
    setText('report-stat-avg-duration', '—');
    setText('report-stat-avg-min', 'Kapanan oturum yok');
  }

  // En yoğun saat
  if (hourly.length > 0) {
    const peak = hourly.reduce((best, cur) => (cur.occupancy_rate > best.occupancy_rate ? cur : best), hourly[0]);
    const peakHourText = `${String(peak.hour).padStart(2, '0')}:00`;
    const peakPct = Math.round((peak.occupancy_rate || 0) * 100);
    setText('report-stat-peak-hour', peakHourText);
    setText('report-stat-peak-sub', `Ort. ${peak.avg_occupied} / ${report.total_slots} slot (%${peakPct})`);
  } else {
    setText('report-stat-peak-hour', '—');
    setText('report-stat-peak-sub', 'Saatlik veri yok');
  }

  // 2. Günlük Gelir Grafiği & Tablosu
  const dailyChart = document.getElementById('report-daily-chart');
  const dailyTbody = document.getElementById('report-daily-tbody');
  const maxRev = Math.max(...daily.map((d) => d.revenue_cents || 0), 1);

  if (dailyChart) {
    if (daily.length === 0) {
      dailyChart.innerHTML = '<div class="empty-state compact"><div class="empty-state-desc">Günlük gelir kaydı bulunamadı.</div></div>';
    } else {
      dailyChart.innerHTML = daily
        .map((d) => {
          const pct = Math.max(4, Math.round(((d.revenue_cents || 0) / maxRev) * 100));
          const tlVal = ((d.revenue_cents || 0) / 100).toFixed(0);
          return `
            <div class="daily-bar-row">
              <div class="daily-bar-label">${formatShortTrDate(d.date)}</div>
              <div class="daily-bar-track" title="${formatShortTrDate(d.date)}: ${((d.revenue_cents || 0) / 100).toFixed(2)} ₺ (${d.sessions} oturum)">
                <div class="daily-bar-fill" style="width: ${pct}%;"></div>
              </div>
              <div class="daily-bar-value">${tlVal} ₺</div>
            </div>
          `;
        })
        .join('');
    }
  }

  if (dailyTbody) {
    dailyTbody.innerHTML = daily
      .map((d) => {
        const para = window.TariffEngine
          ? window.TariffEngine.formatPara(d.revenue_cents || 0)
          : `${((d.revenue_cents || 0) / 100).toFixed(2)} ₺`;
        return `
          <tr>
            <td><strong>${formatShortTrDate(d.date)}</strong></td>
            <td>${d.sessions} oturum</td>
            <td style="text-align:right; font-weight:700; color:#059669;">${para}</td>
          </tr>
        `;
      })
      .join('');
  }

  // 3. Saatlik Ortalama Doluluk Grafiği (00–23)
  const hourlyChart = document.getElementById('report-hourly-chart');
  const hourlySummary = document.getElementById('report-hourly-summary');
  if (hourlyChart) {
    if (hourly.length === 0) {
      hourlyChart.innerHTML = '<div class="empty-state compact"><div class="empty-state-desc">Bu dönem için saatlik doluluk örneği yok.</div></div>';
      if (hourlySummary) hourlySummary.textContent = '';
    } else {
      const hourMap = new Map(hourly.map((h) => [h.hour, h]));
      const cols = [];
      for (let h = 0; h < 24; h++) {
        const item = hourMap.get(h);
        const pct = item ? Math.min(100, Math.round((item.occupancy_rate || 0) * 100)) : 0;
        const avgOcc = item ? item.avg_occupied : 0;
        const barH = item ? Math.max(4, pct) : 2;
        const highClass = pct >= 75 ? 'peak' : pct >= 45 ? 'mid' : 'low';
        cols.push(`
          <div class="hourly-col" title="${String(h).padStart(2, '0')}:00 — Ort. ${avgOcc} / ${report.total_slots} slot (%${pct})">
            <div class="hourly-pct">${pct > 0 ? `%${pct}` : ''}</div>
            <div class="hourly-bar-wrap">
              <div class="hourly-bar ${highClass}" style="height: ${barH}%;"></div>
            </div>
            <div class="hourly-label">${String(h).padStart(2, '0')}</div>
          </div>
        `);
      }
      hourlyChart.innerHTML = `<div class="hourly-bars-grid">${cols.join('')}</div>`;

      if (hourlySummary) {
        const peak = hourly.reduce((a, b) => (b.occupancy_rate > a.occupancy_rate ? b : a), hourly[0]);
        const calm = hourly.reduce((a, b) => (b.occupancy_rate < a.occupancy_rate ? b : a), hourly[0]);
        hourlySummary.textContent =
          `En yoğun: ${String(peak.hour).padStart(2, '0')}:00 (%${Math.round(peak.occupancy_rate * 100)}) · ` +
          `En sakin: ${String(calm.hour).padStart(2, '0')}:00 (%${Math.round(calm.occupancy_rate * 100)})`;
      }
    }
  }
}

function formatShortTrDate(isoDateStr) {
  if (!isoDateStr) return '—';
  const parts = String(isoDateStr).slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDateStr;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

/* ==========================================================================
   8. MODALLAR: ÇIKIŞ FİŞİ VE SLOT DETAYI
   ========================================================================== */

function initModals() {
  // Backdrop tıklaması ile kapat
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        backdrop.classList.remove('open');
      }
    });
  });

  // Kapatma butonları
  document.querySelectorAll('.modal-close-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      btn.closest('.modal-backdrop').classList.remove('open');
    });
  });
}

function openReceiptModal(breakdown) {
  const modal = document.getElementById('receipt-modal');
  if (!modal) return;

  setText('receipt-plate-box', window.ANPR.formatPlaka(breakdown.plate));
  setText('receipt-duration', `${breakdown.duration_min} dakika (${window.TariffEngine.formatSure(breakdown.duration_min)})`);
  setText('receipt-total-due', `${breakdown.total_tl} ₺`);

  const tbody = document.getElementById('receipt-lines-tbody');
  if (tbody) {
    if (breakdown.lines.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; color:#10b981;">İlk 30 dakika ücretsiz — Ücret yok</td></tr>';
    } else {
      tbody.innerHTML = breakdown.lines
        .map(
          (l) => `
          <tr class="receipt-row" style="font-size:12px;">
            <td class="receipt-label">${l.label}</td>
            <td style="text-align:center;">${l.minutes} dk</td>
            <td style="text-align:center;">${l.price_per_min_tl} ₺</td>
            <td style="text-align:right; font-weight:700;">${l.subtotal_tl} ₺</td>
          </tr>
        `
        )
        .join('');
    }
  }

  modal.classList.add('open');
}

function openSlotModal(slotCode) {
  const slot = window.ParkingStore.getAllSlots().find((s) => s.code === slotCode);
  if (!slot) return;

  const modal = document.getElementById('slot-detail-modal');
  if (!modal) return;

  setText('slot-modal-code', slot.code);
  setText('slot-modal-type', slot.type.toUpperCase());
  setText('slot-modal-floor', `${slot.floor_id}. Kat`);

  const isOccupied = slot.status === 'occupied';
  const statusBox = document.getElementById('slot-modal-status-box');
  const actionsBox = document.getElementById('slot-modal-actions-box');

  if (isOccupied) {
    const minutes = window.TariffEngine.sureDakika(slot.entry_at, new Date());
    const fee = window.TariffEngine.hesaplaDakikadan(minutes, window.ParkingStore.tariffs);

    statusBox.innerHTML = `
        <div style="background:#fff1f2; padding:16px; border-radius:8px; border:1px solid #fecdd3;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
            <span style="color:#64748b; font-size:12px;">Park Eden Araç:</span>
            ${window.ANPR.renderPlateBadge(slot.plate, { size: 'md' })}
          </div>
          <div style="font-size:12px; display:flex; justify-content:space-between; margin-bottom:6px;">
            <span style="color:#64748b;">Giriş Saati:</span>
            <span style="font-weight:600; color:#1e1b4b;">${new Date(slot.entry_at).toLocaleTimeString('tr-TR')}</span>
          </div>
          <div style="font-size:12px; display:flex; justify-content:space-between; margin-bottom:6px;">
            <span style="color:#64748b;">Geçen Süre:</span>
            <span style="font-family:monospace; font-weight:700; color:#1e1b4b;">${window.TariffEngine.formatSure(minutes)}</span>
          </div>
          <div style="font-size:13px; display:flex; justify-content:space-between; border-top:1px dashed #cbd5e1; padding-top:8px; margin-top:8px;">
            <span style="color:#64748b; font-weight:600;">Anlık Biriken Ücret:</span>
            <span style="color:#059669; font-weight:800; font-size:16px;">${fee.total_tl} ₺</span>
          </div>
        </div>
      `;

    actionsBox.innerHTML = `
        <button class="btn btn-danger" onclick="window.App.exitSlotVehicle('${slot.plate}')">
          🚗 Bu Aracı Çıkart ve Ücreti Hesapla
        </button>
      `;
  } else {
    statusBox.innerHTML = `
        <div style="background:#ecfdf5; border:1px solid #a7f3d0; border-radius:8px; padding:16px; text-align:center;">
          <span style="color:#059669; font-weight:700; font-size:16px;">Bu Park Yeri Boş</span>
          <p style="color:#64748b; font-size:12px; margin-top:4px;">Aşağıdan hızlıca plaka atayarak araç park edebilirsiniz.</p>
        </div>
        <div style="margin-top:16px;">
          <label style="font-size:12px; color:#475569; display:block; margin-bottom:6px;">Park Edecek Plaka:</label>
          <input type="text" id="slot-modal-plate-input" class="input-plate" value="${window.ANPR.rastgelePlaka()}" placeholder="34ABC123" />
        </div>
      `;

    actionsBox.innerHTML = `
        <button class="btn btn-success" onclick="window.App.parkVehicleToSlot('${slot.code}')">
          🅿️ Bu Slota Park Et
        </button>
      `;
  }

  modal.classList.add('open');
}

/* ==========================================================================
   9. TOAST BİLDİRİMLERİ & YARDIMCILAR
   ========================================================================== */

function formatRequestError(err) {
  if (!err) return 'Beklenmeyen bir hata oluştu.';
  const base = err.message || String(err);
  if (err.status === 409) return `İşlem reddedildi (409): ${base}`;
  if (err.status === 404) return `Kayıt bulunamadı (404): ${base}`;
  if (err.status === 422) return `Geçersiz istek (422): ${base}`;
  if (err.status >= 500) return `Sunucu hatası (${err.status}): ${base}`;
  return base;
}

function showAnprError(message) {
  const el = document.getElementById('anpr-inline-error');
  if (!el) return;
  el.textContent = message;
  el.classList.remove('hidden');
}

function clearAnprError() {
  const el = document.getElementById('anpr-inline-error');
  if (!el) return;
  el.textContent = '';
  el.classList.add('hidden');
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  const icon = type === 'success' ? '✅' : type === 'danger' ? '⚠️' : 'ℹ️';

  toast.innerHTML = `
      <span style="font-size:16px;">${icon}</span>
      <div style="flex:1;">${message}</div>
    `;

  container.appendChild(toast);

  const durationMs = type === 'danger' ? 5500 : 4000;
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(40px)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, durationMs);
}

function handleStoreUpdate(payload) {
  if (payload && payload.event === 'connection.change') {
    updateConnectionBadge(payload);
    updateConnectionBanner(payload);
  } else if (payload && payload.event === 'slot.occupied') {
    if (payload.data && payload.data.plate) {
      updateCameraPreview(payload.data.plate, 'entry', payload.data.slot_code);
    }
  } else if (payload && payload.event === 'slot.freed') {
    if (payload.data && payload.data.plate && payload.data.plate !== '—') {
      updateCameraPreview(payload.data.plate, 'exit', payload.data.slot_code);
    }
  } else if (payload && payload.event === 'session.closed') {
    if (payload.data && payload.data.plate) {
      updateCameraPreview(payload.data.plate, 'exit', payload.data.slot_code);
    }
  } else if (payload && payload.event === 'anpr.read_failed') {
    updateCameraPreview('?? *** ??', 'error', '—', 0.28);
  }
  renderAll();

  // Değişen slotu görsel olarak vurgula
  if (payload && payload.data && payload.data.slot_code) {
    const el = document.getElementById(`slot-card-${payload.data.slot_code}`);
    if (el) {
      el.classList.add('slot-just-updated');
      setTimeout(() => el.classList.remove('slot-just-updated'), 1200);
    }
  }
}

function updateConnectionBadge(payload) {
  const badge = document.getElementById('connection-status-badge');
  const textEl = document.getElementById('connection-status-text');
  if (!badge || !textEl) return;

  const status = payload ? payload.status : (window.ParkingStore ? window.ParkingStore.connectionStatus : 'simulated');
  badge.className = 'status-badge';

  if (status === 'connected_gateway') {
    badge.classList.add('connected');
    textEl.textContent = 'Canlı Gateway (8000)';
    badge.title = "Berat'ın Gateway servisine bağlı (ws://localhost:8000/ws/occupancy) - Veri akışı aktif";
  } else if (status === 'connected_mock') {
    badge.classList.add('connected');
    badge.classList.add('mock');
    textEl.textContent = 'Mock Gateway (8100)';
    badge.title = 'Mock Gateway servisine bağlı (ws://localhost:8100/ws/occupancy) - Veri akışı aktif';
  } else if (status === 'waiting_gateway' || status === 'waiting_mock') {
    badge.classList.add('waiting');
    const port = status.includes('gateway') ? '8000' : '8100';
    textEl.textContent = `Bağlı (${port}), Veri Bekleniyor...`;
    badge.title = `WebSocket bağlantısı açık (port ${port}), ancak henüz yayın mesajı gelmedi (Redis/Core yayını bekleniyor).`;
  } else {
    badge.classList.add('simulated');
    textEl.textContent = 'Yerel Simülasyon';
    badge.title = 'Backend kapalı; yerel simülatör devrede (8000 ve 8100 portları taranıyor)';
  }
}

function renderAll() {
  renderDashboard();
  renderFloorPlan();
  renderAnprLogTable();
  renderSessionsTable();
  renderTariffSchedule();
  updateTariffSimulation();
}

function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

/* ==========================================================================
   10. GLOBAL WINDOW.APP KÖPRÜSÜ
   ========================================================================== */

window.App = {
  goToFloor(level) {
    selectedFloorLevel = level;
    switchTab('floorplan');
    const btn = document.querySelector(`.floor-tab-btn[data-floor="${level}"]`);
    if (btn) btn.click();
  },

  openSlotModal(code) {
    openSlotModal(code);
  },

  async exitSlotVehicle(plate) {
    document.getElementById('slot-detail-modal').classList.remove('open');
    try {
      const breakdown = await window.ParkingStore.vehicleExit(plate);
      openReceiptModal(breakdown);
    } catch (err) {
      showToast(formatRequestError(err), 'danger');
    }
  },

  async parkVehicleToSlot(slotCode) {
    const input = document.getElementById('slot-modal-plate-input');
    const plate = input ? input.value.trim() : '';
    document.getElementById('slot-detail-modal').classList.remove('open');

    try {
      const result = await window.ParkingStore.vehicleEntry(plate, { slotCode: slotCode });
      showToast(`Araç girişi yapıldı: ${window.ANPR.formatPlaka(result.slot.plate)} ➔ Slot: ${result.slot.code}`, 'success');
    } catch (err) {
      showToast(formatRequestError(err), 'danger');
    }
  },

  async exitSessionPlate(plate) {
    try {
      const breakdown = await window.ParkingStore.vehicleExit(plate);
      openReceiptModal(breakdown);
    } catch (err) {
      showToast(formatRequestError(err), 'danger');
    }
  },

  async quickRandomEntry() {
    try {
      const result = await window.ParkingStore.simulateRandomEntry();
      showToast(`Giriş yapıldı: ${window.ANPR.formatPlaka(result.slot.plate)} ➔ Slot: ${result.slot.code}`, 'success');
    } catch (err) {
      showToast(formatRequestError(err), 'danger');
    }
  },

  async quickRandomExit() {
    try {
      const breakdown = await window.ParkingStore.simulateRandomExit();
      openReceiptModal(breakdown);
    } catch (err) {
      showToast(formatRequestError(err), 'danger');
    }
  },

  clearSessionFilters() {
    sessionSearchQuery = '';
    sessionStatusFilter = 'all';
    const searchInput = document.getElementById('session-search-input');
    const statusSelect = document.getElementById('session-status-filter');
    if (searchInput) searchInput.value = '';
    if (statusSelect) statusSelect.value = 'all';
    renderSessionsTable();
  },
};
}) ();

