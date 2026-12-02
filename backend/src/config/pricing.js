/**
 * Official Campaign Pricing & Duration Buffers
 *
 * This module provides a live, Firestore-backed campaign config.
 * The CAMPAIGN_CONFIG object is mutated in-place on every Firestore update,
 * so all existing consumers automatically get the latest data with no refactoring.
 *
 * Call syncPricingConfig() once at server startup to attach the live listener.
 *
 * Rules:
 * - Buffer: Minimum seconds required for the call to be considered 'Billable'
 * - Price: The cost deducted from the agent's wallet when the buffer is met
 */

// ── Default (seed) values ─────────────────────────────────────────────────────
// These are the fallback values used before Firestore data is loaded.
// If Firestore has a system/pricing document, it will overwrite these at startup.
const CAMPAIGN_CONFIG = {
  // FE (Final Expense)
  fe_inbounds_short: {
    label: 'FE Inbounds Short Duration',
    buffer: 10,
    price: 25.00,
  },

  fe_inbounds: {
    label: 'FE Inbounds',
    buffer: 90, // seconds
    price: 50.00
  },

  fe_tv_calls: {
    label: 'FE TV Calls',
    buffer: 30,
    price: 65.00,
  },
  // Medicare
  medicare_transfers: {
    label: 'Medicare Transfers',
    buffer: 120,
    price: 25.00,
  },
  medicare_inbound_2: {
    label: 'Medicare Inbounds (2)',
    buffer: 15,
    price: 15.00,
  },
  // ACA
  aca_transfers: {
    label: 'ACA Transfers',
    buffer: 120,
    price: 30.00,
    acaTransferEnabled: true,
  },
};

// ── Live sync from Firestore ──────────────────────────────────────────────────
let _unsubscribe = null;

/**
 * Attaches a Firestore onSnapshot listener to `system/pricing`.
 * On every update, CAMPAIGN_CONFIG is mutated in-place so all existing
 * require() consumers receive the new values without restarting.
 * Returns a promise that resolves once the first snapshot is received.
 */
function syncPricingConfig() {
  return new Promise((resolve, reject) => {
    try {
      const { getDb } = require('./firestoreDb');
      const db = getDb();
      if (!db) {
        console.warn('[Pricing] Firestore unavailable — using hardcoded campaign defaults.');
        resolve();
        return;
      }

      let resolved = false;

      _unsubscribe = db.collection('system').doc('pricing').onSnapshot(
        (snap) => {
          if (snap.exists) {
            const data = snap.data();
            const campaigns = data?.campaigns || {};

            // Firestore is the list of live campaigns. Add and update from it,
            // then drop anything an admin deleted so a restart cannot bring a
            // hardcoded seed back. An empty map is ignored so a bad write
            // cannot wipe routing.
            const liveIds = new Set();
            Object.keys(campaigns).forEach((id) => {
              const c = campaigns[id];
              if (!c || typeof c !== 'object') return; // skip malformed entries
              liveIds.add(id);
              CAMPAIGN_CONFIG[id] = {
                label: String(c.label || id),
                buffer: Number(c.buffer) || 0,
                price: Number(c.price) || 0,
                agencyId: c.agencyId == null || c.agencyId === '' ? null : String(c.agencyId),
                locked: Boolean(c.locked),
                allowRefunds: c.allowRefunds !== false,
                isRaw: c.isRaw === true,
                acaTransferEnabled: typeof c.acaTransferEnabled === 'boolean'
                  ? c.acaTransferEnabled
                  : id === 'aca_transfers',
              };
            });
            if (liveIds.size > 0) {
              Object.keys(CAMPAIGN_CONFIG).forEach((id) => {
                if (!liveIds.has(id)) delete CAMPAIGN_CONFIG[id];
              });
            }

            console.log(`[Pricing] ✅ Live config synced — ${Object.keys(CAMPAIGN_CONFIG).length} campaigns loaded.`);

          } else {
            // Document doesn't exist yet — seed it with the defaults
            console.log('[Pricing] system/pricing document not found — writing defaults to Firestore.');
            const defaultCampaigns = {};
            Object.keys(CAMPAIGN_CONFIG).forEach((id) => {
              defaultCampaigns[id] = { ...CAMPAIGN_CONFIG[id] };
            });
            snap.ref.set({ campaigns: defaultCampaigns }).catch((err) => {
              console.error('[Pricing] Failed to seed default campaigns:', err.message);
            });
          }

          if (!resolved) {
            resolved = true;
            resolve();
          }
        },
        (err) => {
          console.error('[Pricing] Firestore listener error:', err.message);
          if (!resolved) {
            resolved = true;
            resolve(); // don't block startup on a listener error
          }
        }
      );
    } catch (err) {
      console.error('[Pricing] syncPricingConfig failed:', err.message);
      resolve();
    }
  });
}

/**
 * Cleanly detach the Firestore listener (e.g., in tests or graceful shutdown).
 */
function stopPricingSync() {
  if (_unsubscribe) {
    _unsubscribe();
    _unsubscribe = null;
  }
}

/**
 * Returns true if the campaign uses ACA conference-from-start routing,
 * Marketplace broker transfer, dialpad, and conference termination safeguards.
 * Falls back to true for the legacy 'aca_transfers' ID if the flag is not set.
 */
function isAcaTransferCampaign(campaignId) {
  if (!campaignId) return false;
  const cfg = CAMPAIGN_CONFIG[campaignId];
  if (cfg && typeof cfg.acaTransferEnabled === 'boolean') {
    return cfg.acaTransferEnabled;
  }
  return campaignId === 'aca_transfers';
}

module.exports = { CAMPAIGN_CONFIG, syncPricingConfig, stopPricingSync, isAcaTransferCampaign };

