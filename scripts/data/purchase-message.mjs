import { CARD_STATUSES, MODULE_ID } from "../config.mjs";
import { EnchantedItemBlueprint } from "./enchanted-item-blueprint.mjs";
import { Shop } from "./shop-data.mjs";
import { SpellScrollBlueprint } from "./spell-scroll-blueprint.mjs";
import Transaction from "./transaction-data.mjs";

const {
  ArrayField, BooleanField, DocumentUUIDField, EmbeddedDataField, FilePathField, NumberField, SchemaField, StringField
} = foundry.data.fields;

/**
 * @import ShopSheet from "../applications/shops/shop-sheet.mjs";
 * @import { CurrencyPart, PurchaseBuyLine, PurchaseSellLine, PurchaseMessageCardData } from "../_types.mjs";
 */

/**
 * Template used to render a purchase chat card.
 * @type {string}
 */
const TEMPLATE = "modules/simple-shop-craft-5e/templates/chat/purchase-card.hbs";

/**
 * A data model that represents a purchase chat card's own flag data.
 * @extends {foundry.abstract.DataModel<PurchaseMessageCardData>}
 * @mixes PurchaseMessageCardData
 */
export class PurchaseMessageData extends foundry.abstract.DataModel {

  /** @override */
  static defineSchema() {
    return {
      status: new StringField({ initial: "pending", choices: Object.keys(CARD_STATUSES) }),
      shopId: new StringField({ blank: true }),
      shopName: new StringField(),
      shopImg: new FilePathField({ categories: ["IMAGE"] }),
      actorUuid: new DocumentUUIDField({ type: "Actor" }),
      actorName: new StringField(),
      buyLines: new ArrayField(new SchemaField({
        _id: new StringField({ blank: true }),
        identifier: new StringField({ blank: true }),
        uuid: new DocumentUUIDField({ type: "Item", blank: true }),
        generated: new EmbeddedDataField(EnchantedItemBlueprint, { nullable: true, initial: null }),
        spellScroll: new EmbeddedDataField(SpellScrollBlueprint, { nullable: true, initial: null }),
        isService: new BooleanField({ initial: false }),
        name: new StringField(), img: new FilePathField({ categories: ["IMAGE"] }),
        quantity: new NumberField(), priceCP: new NumberField(), bundleSize: new NumberField({ initial: 1 }),
        subtotal: currencyPartsField()
      })),
      sellLines: new ArrayField(new SchemaField({
        itemId: new StringField(),
        name: new StringField(), img: new FilePathField({ categories: ["IMAGE"] }),
        quantity: new NumberField(), priceCP: new NumberField(), fullPrice: new BooleanField(),
        subtotal: currencyPartsField()
      })),
      total: currencyPartsField(),
      netCP: new NumberField({ initial: 0 })
    };
  }

  /* -------------------------------------------- */

  /**
   * IDs of the messages whose decision is currently being applied on this client.
   * @type {Set<string>}
   */
  static #processing = new Set();

  /* -------------------------------------------- */

  /**
   * Create a chat message requesting GM confirmation for a pending buy/sell transaction.
   * @param {object} options
   * @param {ShopSheet} options.shopSheet  The shop editor the transaction originates from.
   * @param {Actor5e} options.actor        The acting actor.
   * @param {object[]} options.buyLines    Buy cart lines, as prepared by {@link ShopSheet#cartLines}.
   * @param {object[]} options.sellLines   Sell cart lines, as prepared by {@link ShopSheet#sellLines}.
   * @param {object[]} options.totalParts  Combined (buy - sell) price breakdown parts.
   * @param {number} options.netCP         Combined total in copper; negative = actor owes, positive = actor is owed.
   * @returns {Promise<ChatMessage>}
   */
  static async create({ shopSheet, actor, buyLines, sellLines, totalParts, netCP }) {
    const purchase = new PurchaseMessageData({
      shopId: shopSheet.shopId, shopName: shopSheet.shop.name, shopImg: shopSheet.shop.displayImg,
      actorUuid: actor.uuid, actorName: actor.name,
      buyLines: buyLines.map(row => ({
        _id: row.entry._id, identifier: row.entry.identifier, uuid: row.entry.uuid,
        generated: row.entry.generated ?? null, spellScroll: row.entry.spellScroll ?? null,
        isService: row.entry.isService ?? false,
        name: row.item.name, img: row.itemImg, quantity: row.cartQuantity, priceCP: row.priceCP,
        bundleSize: row.bundleSize ?? 1, subtotal: row.subtotal
      })),
      sellLines: sellLines.map(row => ({
        itemId: row.item.id,
        name: row.item.name, img: row.item.img, quantity: row.sellQuantity, priceCP: row.priceCP,
        fullPrice: row.fullPrice, subtotal: row.subtotal
      })),
      total: totalParts, netCP
    });

    return ChatMessage.create({
      content: await purchase.renderContent(),
      speaker: ChatMessage.getSpeaker({ actor }),
      flags: { [MODULE_ID]: { purchase: purchase.toObject() } }
    });
  }

  /* -------------------------------------------- */

  /**
   * Wire the Accept/Reject buttons on a rendered purchase card. Active GM only.
   * @param {ChatMessage} message  The rendered chat message.
   * @param {HTMLElement} html     Root element of the rendered message.
   */
  static onRender(message, html) {
    const flag = message.getFlag(MODULE_ID, "purchase");
    if ( !flag || (flag.status !== "pending") ) return;

    if ( !game.user.isActiveGM ) {
      html.querySelector(".card-buttons")?.remove();
      return;
    }

    const purchase = new PurchaseMessageData(flag);
    html.querySelector('[data-action="acceptPurchase"]')?.addEventListener("click", event => purchase.#handleDecision(message, "accepted", event.currentTarget));
    html.querySelector('[data-action="rejectPurchase"]')?.addEventListener("click", event => purchase.#handleDecision(message, "rejected", event.currentTarget));
  }

  /* -------------------------------------------- */

  /**
   * Render this card's content for its current status.
   * @returns {Promise<string>}
   */
  async renderContent() {
    return foundry.applications.handlebars.renderTemplate(TEMPLATE, {
      ...this.toObject(), pending: this.status === "pending", statusLabel: _loc(CARD_STATUSES[this.status].label),
      buyLines: this.buyLines.filter(l => !l.isService), serviceLines: this.buyLines.filter(l => l.isService)
    });
  }

  /* -------------------------------------------- */

  /**
   * Record the GM's decision on this pending transaction.
   * @param {ChatMessage} message              The purchase chat message.
   * @param {"accepted"|"rejected"} decision
   * @param {HTMLButtonElement} button         The clicked button, disabled while the decision is applied.
   * @returns {Promise<void>}
   */
  async #handleDecision(message, decision, button) {
    const processing = PurchaseMessageData.#processing;
    if ( processing.has(message.id) || (message.getFlag(MODULE_ID, "purchase")?.status !== "pending") ) return;
    processing.add(message.id);
    button.disabled = true;
    try {
      if ( decision === "accepted" ) {
        const result = await Shop.applyPurchase(this.toObject());
        if ( !result.ok ) {
          ui.notifications.error(result.error, { localize: true });
          return;
        }
        try {
          await Transaction.log(this.toObject());
        } catch ( err ) {
          console.warn(`${MODULE_ID} | Failed to log the transaction:`, err);
        }
      }

      this.updateSource({ status: decision });
      await message.update({
        content: await this.renderContent(),
        [`flags.${MODULE_ID}.purchase`]: this.toObject()
      });
    } finally {
      processing.delete(message.id);
      button.disabled = false;
    }
  }
}

/* -------------------------------------------- */

/**
 * A currency breakdown, largest denomination to smallest.
 * @returns {ArrayField}
 */
function currencyPartsField() {
  return new ArrayField(new SchemaField({ denomination: new StringField(), value: new NumberField() }));
}
