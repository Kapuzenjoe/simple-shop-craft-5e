import BaseShopConfig from "./base-shop-config.mjs";

/**
 * Dialog to manage a shop's per-player discount overrides and haggling locks.
 * @param {object} options
 * @param {(actorUuid: string, updateData: object) => Promise<void>} options.onUpdatePlayerDiscount
 */
export default class PlayersConfig extends BaseShopConfig {
  constructor({ onUpdatePlayerDiscount, ...options }={}) {
    super(options);
    this.onUpdatePlayerDiscount = onUpdatePlayerDiscount;
  }

  /* -------------------------------------------- */

  /** @override */
  static DEFAULT_OPTIONS = {
    id: "players-config-{id}",
    window: { title: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.Tabs.Players" },
    form: { handler: PlayersConfig.#onSubmit },
    actions: {
      removePlayerDiscount: PlayersConfig.#removePlayerDiscount,
      resetHaggling: PlayersConfig.#resetHaggling
    }
  };

  /* -------------------------------------------- */

  /** @override */
  static PARTS = {
    ...super.PARTS,
    content: { template: "modules/simple-shop-craft-5e/templates/shops/shop-config/players-config/content.hbs" }
  };

  /* -------------------------------------------- */

  /**
   * Callback receiving a haggling-lock update for one actor.
   * @type {(actorUuid: string, updateData: object) => Promise<void>}
   */
  onUpdatePlayerDiscount;

  /* -------------------------------------------- */

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const rows = this.shopSheet.shop.playerDiscounts.map(({ actor: uuid, buyModifier, sellModifier }, index) => {
      const actor = fromUuidSync(uuid);
      return {
        index, actorUuid: uuid, actorImg: actor?.img, actorName: actor?.name, buyModifier, sellModifier,
        hagglingLocked: this.shopSheet.shop.hasHagglingLocks(uuid),
        template: "modules/simple-shop-craft-5e/templates/shops/shop-config/players-config/row.hbs"
      };
    });
    context.table = {
      hasRows: rows.length > 0,
      emptyLabel: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.Players.None",
      sections: [{
        label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.Player",
        columns: [
          { id: "discount", label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.Tabs.Buy" },
          { id: "discount", label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.Tabs.Sell" },
          { id: "controls" }
        ],
        rows
      }]
    };
    return context;
  }

  /* -------------------------------------------- */

  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    const tags = this.element.querySelector('document-tags[name="newPlayerActors"]');
    tags?.addEventListener("change", async () => {
      const listed = this.shopSheet.shop.playerDiscounts.map(pd => pd.actor);
      await this.#persistPlayerList(Array.from(new Set([...listed, ...tags.value])));
      this.render({ parts: ["content"] });
    });
  }

  /* -------------------------------------------- */

  /**
   * Persist a list of actors as player discount entries, preserving existing discounts and haggling state.
   * @param {string[]} actorUuids  Actors to list, in display order.
   * @returns {Promise<void>}
   */
  async #persistPlayerList(actorUuids) {
    const existing = new Map(this.shopSheet.shop.playerDiscounts.map(pd => [pd.actor, pd]));
    const playerDiscounts = actorUuids.map(uuid => ({
      actor: uuid,
      buyModifier: existing.get(uuid)?.buyModifier ?? null,
      sellModifier: existing.get(uuid)?.sellModifier ?? null,
      hagglingLocks: existing.get(uuid)?.hagglingLocks ?? {}
    }));
    await this.onUpdate({ playerDiscounts });
  }

  /* -------------------------------------------- */

  /**
   * Handle removing a player from the list.
   * @this {PlayersConfig}
   * @param {Event} event         Triggering click event.
   * @param {HTMLElement} target  Button that was clicked.
   * @returns {Promise<void>}
   */
  static async #removePlayerDiscount(event, target) {
    const uuid = target.closest("li")?.dataset.actorUuid;
    const actorUuids = this.shopSheet.shop.playerDiscounts.map(pd => pd.actor).filter(u => u !== uuid);
    await this.#persistPlayerList(actorUuids);
  }

  /* -------------------------------------------- */

  /**
   * Handle resetting a player's haggling lock.
   * @this {PlayersConfig}
   * @param {Event} event         Triggering click event.
   * @param {HTMLElement} target  Button that was clicked.
   * @returns {Promise<void>}
   */
  static async #resetHaggling(event, target) {
    const uuid = target.closest("li")?.dataset.actorUuid;
    await this.onUpdatePlayerDiscount(uuid, { hagglingLocks: {} });
  }

  /* -------------------------------------------- */

  /**
   * Handle persisting per-player buy/sell modifiers from the form's number inputs.
   * @this {PlayersConfig}
   * @param {Event} event                Triggering submit event.
   * @param {HTMLFormElement} form       The submitted form.
   * @param {FormDataExtended} formData  Data from the form.
   * @returns {Promise<void>}
   */
  static async #onSubmit(event, form, formData) {
    if ( event.target?.name === "newPlayerActors" ) return;
    const data = foundry.utils.expandObject(formData.object);
    const existing = new Map(this.shopSheet.shop.playerDiscounts.map(pd => [pd.actor, pd]));
    const playerDiscounts = Object.values(data.playerDiscounts ?? {}).map(row => ({
      actor: row.actor,
      buyModifier: ((row.buy === "") || (row.buy == null)) ? null : Number(row.buy),
      sellModifier: ((row.sell === "") || (row.sell == null)) ? null : Number(row.sell),
      hagglingLocks: existing.get(row.actor)?.hagglingLocks ?? {}
    }));
    await this.onUpdate({ playerDiscounts });
  }
}
