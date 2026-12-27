import { MODULE_ID, SETTING_KEYS } from "../config.mjs";
import {
  createSpellScroll, deductActorCurrencyChecked, findStack, formatDuration, isCalendarModeActive,
  maxHoursPerWorkday, shouldHandleWorldTimeAdvance
} from "../utils.mjs";
import { EnchantedItemBlueprint } from "./enchanted-item-blueprint.mjs";
import { Recipe } from "./recipe-data.mjs";
import { ShopItemEntry } from "./shop-data.mjs";
import ProgressHoursDialog from "../applications/craft/progress-hours-dialog.mjs";

const { ArrayField, DocumentUUIDField, EmbeddedDataField, NumberField, SchemaField, StringField } = foundry.data.fields;

/**
 * @import { InProgressCraftData } from "../_types.mjs";
 */

/**
 * Activity type used for the "Progress Craft" activity — generic, no combat mechanics.
 * @type {string}
 */
const ACTIVITY_TYPE = "utility";

/**
 * Marker block holding the progress status within an in-progress craft item's description.
 * @type {RegExp}
 */
const PROGRESS_BLOCK_REGEX = /<div class="simple-shop-craft-5e craft-progress">[\s\S]*?<\/div>/;

/**
 * Template used to render a craft-progress chat card.
 * @type {string}
 */
const PROGRESS_TEMPLATE = "modules/simple-shop-craft-5e/templates/chat/progress-card.hbs";

/**
 * Round a number of hours to the nearest minute.
 * @param {number} value
 * @returns {number}
 */
const roundToMinute = value => Math.round(value * 60) / 60;

/**
 * A data model that represents a craft in progress, tracked via a consumable item's own flags.
 * @extends {foundry.abstract.DataModel<InProgressCraftData>}
 * @mixes InProgressCraftData
 */
export class InProgressCraft extends foundry.abstract.DataModel {

  /* -------------------------------------------- */
  /*  Model Configuration                         */
  /* -------------------------------------------- */

  /** @override */
  static defineSchema() {
    return {
      recipeId: new StringField({ blank: true }),
      targetItem: new SchemaField({
        identifier: new StringField({ blank: true }),
        uuid: new DocumentUUIDField({ type: "Item", blank: true }),
        generated: new EmbeddedDataField(EnchantedItemBlueprint, { nullable: true, initial: null })
      }),
      targetQuantity: new NumberField({ required: true, initial: 1, integer: true, min: 1 }),
      remaining: new NumberField({ required: true, initial: 1, integer: true, min: 1 }),
      spellUuid: new DocumentUUIDField({ type: "Item", blank: true }),
      scrollValues: new SchemaField({
        dc: new NumberField({ required: true }), bonus: new NumberField({ required: true })
      }, { nullable: true, initial: null }),
      activityId: new StringField({ blank: true }),
      totalHours: new NumberField({ required: true, initial: 0 }),
      hoursPerUse: new NumberField({ initial: null, nullable: true }),
      progress: new NumberField({ required: true, initial: 0 }),
      pendingStart: new NumberField({ initial: null, nullable: true }),
      pendingHours: new NumberField({ initial: null, nullable: true }),
      pendingMessageId: new StringField({ blank: true }),
      pendingAssistants: new ArrayField(new DocumentUUIDField({ type: "Actor" }))
    };
  }

  /* -------------------------------------------- */

  /**
   * UUIDs of the in-progress craft items whose pending session is being resolved on this client.
   * @type {Set<string>}
   */
  static #resolving = new Set();

  /* -------------------------------------------- */
  /*  Methods                                     */
  /* -------------------------------------------- */

  /**
   * Validate and apply an accepted craft start: create the in-progress craft item on the actor, then consume
   * the contributed gold and materials. The item is removed again if consuming them fails.
   * @param {object} craft  Pending craft-card flag data.
   * @returns {Promise<{ ok: true }|{ ok: false, error: string }>}
   */
  static async start(craft) {
    const actor = fromUuidSync(craft.actorUuid);
    if ( !actor ) return { ok: false, error: "SIMPLE_SHOP_CRAFT_5E.CraftCard.MissingActor" };

    const itemUpdates = [];
    const itemsToDelete = [];
    const remaining = new Map();
    for ( const line of craft.materialLines ) {
      const owned = actor.items.get(line.itemId);
      if ( !owned ) return { ok: false, error: "SIMPLE_SHOP_CRAFT_5E.CraftCard.MissingMaterial" };
      const available = remaining.has(line.itemId) ? remaining.get(line.itemId) : owned.system.quantity;
      if ( available < line.quantity ) return { ok: false, error: "SIMPLE_SHOP_CRAFT_5E.CraftCard.MissingMaterial" };
      remaining.set(line.itemId, available - line.quantity);
    }
    for ( const [itemId, left] of remaining ) {
      if ( left > 0 ) itemUpdates.push({ _id: itemId, "system.quantity": left });
      else itemsToDelete.push(itemId);
    }

    const inProgress = new InProgressCraft({
      recipeId: craft.recipeId, targetItem: craft.targetItem, targetQuantity: craft.targetQuantity,
      remaining: craft.count, spellUuid: craft.spellUuid || "", scrollValues: craft.scrollValues ?? null,
      activityId: foundry.utils.randomID(), totalHours: roundToMinute(craft.totalHours),
      hoursPerUse: craft.hoursPerUse, progress: 0
    });
    const [item] = await actor.createEmbeddedDocuments("Item", [{
      name: _loc("SIMPLE_SHOP_CRAFT_5E.Craft.InProgressName", { name: craft.targetName }),
      type: "consumable",
      img: craft.targetImg,
      system: {
        quantity: 1, price: craft.halfPrice ?? { value: 0, denomination: "gp" },
        weight: craft.weight ?? { value: 0, units: game.dnd5e.utils.defaultUnits("weight") },
        description: { value: inProgress.applyProgressDescription("") }
      },
      flags: { [MODULE_ID]: { craft: inProgress.toObject() } }
    }]);
    let started = false;
    try {
      await inProgress.createActivity(item);
      if ( craft.goldCP > 0 ) {
        const result = await deductActorCurrencyChecked(actor, craft.goldCP);
        if ( !result.ok ) return result;
      }
      if ( itemUpdates.length ) await actor.updateEmbeddedDocuments("Item", itemUpdates);
      if ( itemsToDelete.length ) await actor.deleteEmbeddedDocuments("Item", itemsToDelete);
      started = true;
    } finally {
      if ( !started ) await item.delete();
    }

    return { ok: true };
  }

  /* -------------------------------------------- */

  /**
   * Check the assistants of a progress session against the craft's recipe and their remaining workday, then charge
   * each of them the hours worked. Runs on a GM client, as a player cannot write the flags of an actor they don't own.
   * @param {string} itemUuid           UUID of the in-progress craft item.
   * @param {string[]} assistantUuids   UUIDs of the assisting actors.
   * @param {number} hours              Hours each assistant works this session.
   * @param {User} user                 The user starting the session.
   * @returns {Promise<boolean>}        Whether every assistant is eligible and has been charged.
   */
  static async chargeAssistants(itemUuid, assistantUuids, hours, user) {
    const item = fromUuidSync(itemUuid);
    const flag = item?.getFlag(MODULE_ID, "craft");
    const recipe = Recipe.get(flag?.recipeId);
    if ( !recipe || !item.actor.testUserPermission(user, "OWNER") ) return false;

    const craft = new InProgressCraft(flag);
    const assistants = assistantUuids.map(uuid => fromUuidSync(uuid));
    if ( assistants.some(actor => !actor) ) return false;
    const eligible = assistants.every(actor => {
      if ( !recipe.checkProficiency(actor, { workshopClaimed: true }).eligible ) return false;
      return roundToMinute(hours) <= roundToMinute(craft.#remainingBudget(actor).remainingToday);
    });
    if ( !eligible ) return false;

    await Promise.all(assistants.map(actor => {
      const workedToday = actor.getFlag(MODULE_ID, "hoursWorkedToday") ?? 0;
      return actor.setFlag(MODULE_ID, "hoursWorkedToday", roundToMinute(workedToday + hours));
    }));
    return true;
  }

  /* -------------------------------------------- */

  /**
   * Ask a GM client to charge the assistants of a progress session, notifying the user if that fails.
   * @param {Item5e} item               The in-progress craft item.
   * @param {string[]} assistantUuids   UUIDs of the assisting actors.
   * @param {number} hours              Hours each assistant works this session.
   * @returns {Promise<boolean>}        Whether the assistants have been charged.
   */
  static async #requestCharge(item, assistantUuids, hours) {
    const gm = game.users.activeGM;
    if ( !gm ) {
      ui.notifications.warn("SIMPLE_SHOP_CRAFT_5E.ShopEditor.NoActiveGM", { localize: true });
      return false;
    }
    let charged = false;
    try {
      charged = await gm.query(`${MODULE_ID}.chargeAssistants`, { itemUuid: item.uuid, assistantUuids, hours });
    } catch ( err ) {
      console.error(err);
    }
    if ( !charged ) ui.notifications.warn("SIMPLE_SHOP_CRAFT_5E.Craft.AssistantsUnavailable", { localize: true });
    return charged;
  }

  /* -------------------------------------------- */

  /**
   * Handle configuring a use of the "Progress Craft" activity: replace dnd5e's own usage dialog with one
   * that lets the player choose how many hours of progress this use contributes.
   * @param {Activity} activity
   * @param {ActivityUseConfiguration} usageConfig
   * @param {ActivityDialogConfiguration} dialogConfig
   * @param {ActivityMessageConfiguration} messageConfig
   * @returns {boolean|void}  Explicitly returns `false` to prevent activity use while a session is pending.
   */
  static onPreUseActivity(activity, usageConfig, dialogConfig, messageConfig) {
    const item = activity.item;
    const flag = item?.getFlag(MODULE_ID, "craft");
    if ( !flag || (flag.activityId !== activity.id) ) return;

    if ( flag.pendingStart != null ) {
      ui.notifications.warn("SIMPLE_SHOP_CRAFT_5E.Craft.SessionPending", { localize: true });
      return false;
    }

    const craft = new InProgressCraft(flag);
    const { dailyMax, workedToday, max } = craft.#remainingBudget(item.actor);
    usageConfig.scaling = 0;
    dialogConfig.applicationClass = ProgressHoursDialog;
    dialogConfig.options = {
      max, initial: Math.min(max, craft.hoursPerUse ?? max), workedToday, dailyMax,
      remainingProgress: craft.totalHours - craft.progress, assistants: craft.#assistants(item.actor)
    };
    messageConfig.create = false;
  }

  /* -------------------------------------------- */

  /**
   * Handle a use of the "Progress Craft" activity: in calendar mode, start a pending session instead of
   * crediting progress immediately; otherwise advance progress right away, completing the craft once full.
   * @param {Activity} activity
   * @param {ActivityUseConfiguration} usageConfig
   * @returns {Promise<void>}
   */
  static async onPostUseActivity(activity, usageConfig) {
    const item = activity.item;
    const flag = item?.getFlag(MODULE_ID, "craft");
    if ( !flag || (flag.activityId !== activity.id) ) return;

    const craft = new InProgressCraft(flag);
    const requested = usageConfig.simpleShopCraft5e?.hoursThisUse ?? craft.hoursPerUse ?? maxHoursPerWorkday();
    const assistantUuids = usageConfig.simpleShopCraft5e?.assistantUuids ?? [];
    const share = 1 + assistantUuids.length;
    const { remainingToday } = craft.#remainingBudget(item.actor);
    const hoursThisUse = Math.min(requested, remainingToday, (craft.totalHours - craft.progress) / share);
    if ( hoursThisUse <= 0 ) return;

    if ( ((craft.progress + (hoursThisUse * share)) >= craft.totalHours) && !(await craft.#resolveTarget()) ) return;
    if ( assistantUuids.length && !(await InProgressCraft.#requestCharge(item, assistantUuids, hoursThisUse)) ) return;

    const assistants = assistantUuids.map(uuid => fromUuidSync(uuid));

    if ( isCalendarModeActive() ) {
      const { ProgressSessionMessageData } = await import("./progress-session-message.mjs");
      const message = await ProgressSessionMessageData.create(item, item.actor, hoursThisUse, assistants);
      craft.updateSource({
        pendingStart: game.time.worldTime, pendingHours: hoursThisUse, pendingMessageId: message.id,
        pendingAssistants: assistantUuids
      });
      await item.update({ [`flags.${MODULE_ID}.craft`]: craft.toObject() });
      return;
    }

    await craft.creditProgress(item, hoursThisUse, assistants);
  }

  /* -------------------------------------------- */

  /**
   * Credit progress hours toward this craft, post a progress-update chat message (or complete the craft
   * once its total is reached), and persist the result. Nothing is credited if the craft would complete
   * but its target item can't be found.
   * @param {Item5e} item                 The in-progress craft item.
   * @param {number} hours                Hours worked by the crafter. Each assistant adds the same hours of progress.
   * @param {Actor5e[]} [assistants=[]]   Actors assisting the crafter.
   * @returns {Promise<boolean>}          Whether the progress was credited.
   */
  async creditProgress(item, hours, assistants=[]) {
    const progress = roundToMinute(this.progress + (hours * (1 + assistants.length)));
    if ( (progress >= this.totalHours) && !(await this.#resolveTarget()) ) {
      await this.#saveProgress(item);
      return false;
    }
    this.updateSource({ progress });

    const actor = item.actor;
    if ( actor ) {
      const workedToday = actor.getFlag(MODULE_ID, "hoursWorkedToday") ?? 0;
      await actor.setFlag(MODULE_ID, "hoursWorkedToday", roundToMinute(workedToday + hours));
    }

    await ChatMessage.create({
      content: await foundry.applications.handlebars.renderTemplate(PROGRESS_TEMPLATE, {
        itemImg: item.img, itemName: item.name, actorName: actor?.name ?? "",
        assistantNames: assistants.map(a => a.name).join(", "),
        hoursWorkedLabel: _loc(assistants.length
          ? "SIMPLE_SHOP_CRAFT_5E.Craft.ProgressCard.HoursWorkedAssisted"
          : "SIMPLE_SHOP_CRAFT_5E.Craft.ProgressCard.HoursWorked", {
          hours: formatDuration(hours, { days: false }),
          progress: formatDuration(hours * (1 + assistants.length), { days: false })
        }),
        progressLabel: this.#progressLabel()
      }),
      speaker: ChatMessage.getSpeaker({ actor })
    });

    if ( this.progress >= this.totalHours ) {
      await this.complete(item);
      return true;
    }

    await this.#saveProgress(item);
    return true;
  }

  /* -------------------------------------------- */

  /**
   * Resolve this craft's currently pending calendar-mode session: credit the full planned hours once
   * naturally elapsed, or only the hours actually elapsed so far if ended early. Assistants get the hours back
   * that were not credited.
   * @param {Item5e} item
   * @param {object} [options={}]
   * @param {boolean} [options.early=false]  End the session now instead of waiting out its planned duration.
   * @returns {Promise<void>}
   */
  async resolvePendingSession(item, { early=false }={}) {
    const resolving = InProgressCraft.#resolving;
    if ( (this.pendingStart == null) || resolving.has(item.uuid) ) return;
    resolving.add(item.uuid);
    try {
      const elapsedHours = Math.max(0, (game.time.worldTime - this.pendingStart) / 3600);
      const hours = early ? Math.min(this.pendingHours, elapsedHours) : this.pendingHours;
      let unusedHours = this.pendingHours - hours;
      const assistants = this.pendingAssistants.map(uuid => fromUuidSync(uuid)).filter(Boolean);
      const messageId = this.pendingMessageId;
      this.updateSource({ pendingStart: null, pendingHours: null, pendingMessageId: "", pendingAssistants: [] });
      if ( !(await this.creditProgress(item, hours, assistants)) ) unusedHours += hours;
      if ( unusedHours > 0 ) {
        await Promise.all(assistants.map(assistant => {
          const workedToday = assistant.getFlag(MODULE_ID, "hoursWorkedToday") ?? 0;
          return assistant.setFlag(MODULE_ID, "hoursWorkedToday", Math.max(0, roundToMinute(workedToday - unusedHours)));
        }));
      }
      const { ProgressSessionMessageData } = await import("./progress-session-message.mjs");
      await ProgressSessionMessageData.resolve(messageId);
    } finally {
      resolving.delete(item.uuid);
    }
  }

  /* -------------------------------------------- */

  /**
   * Handle Foundry's `updateWorldTime` hook.
   * @param {number} worldTime
   * @param {number} dt
   * @returns {Promise<void>}
   */
  static async onUpdateWorldTime(worldTime, dt) {
    if ( !shouldHandleWorldTimeAdvance(dt) ) return;

    for ( const actor of game.actors ) {
      for ( const item of actor.items ) {
        const flag = item.getFlag(MODULE_ID, "craft");
        if ( flag?.pendingStart == null ) continue;
        const craft = new InProgressCraft(flag);
        if ( (worldTime - craft.pendingStart) / 3600 < craft.pendingHours ) continue;
        await craft.resolvePendingSession(item);
      }
    }
  }

  /* -------------------------------------------- */

  /**
   * Self-healing: on every render of an owned character sheet, recreate a deleted "Progress Craft" activity and
   * reconcile it to the current activity definition, and refresh a missing or stale progress block in
   * the description of any in-progress craft item.
   * @param {Application5e} app
   * @returns {Promise<void>}
   */
  static async onRenderCharacterActorSheet(app) {
    const actor = app.actor;
    if ( !actor?.isOwner ) return;

    for ( const item of actor.items ) {
      const flag = item.getFlag(MODULE_ID, "craft");
      if ( !flag?.activityId ) continue;
      const craft = new InProgressCraft(flag);

      await craft.createActivity(item);

      const description = item.system.description.value ?? "";
      const updated = craft.applyProgressDescription(description);
      if ( updated !== description ) await item.update({ "system.description.value": updated });
    }
  }

  /* -------------------------------------------- */

  /**
   * Handle a completed rest: reset the actor's tracked crafting hours for the day on a long rest.
   * @param {Actor5e} actor
   * @param {object} result
   * @param {RestConfiguration} config
   * @returns {Promise<void>}
   */
  static async onRestCompleted(actor, result, config) {
    if ( config.type !== "long" ) return;
    await actor.unsetFlag(MODULE_ID, "hoursWorkedToday");
  }

  /* -------------------------------------------- */

  /**
   * Insert or replace the progress status block within a description, preserving the rest of it.
   * @param {string} description  Current description HTML.
   * @returns {string}
   */
  applyProgressDescription(description) {
    const block = `<div class="simple-shop-craft-5e craft-progress"><p>${this.#progressLabel()}</p></div>`;
    return PROGRESS_BLOCK_REGEX.test(description)
      ? description.replace(PROGRESS_BLOCK_REGEX, block)
      : description + block;
  }

  /* -------------------------------------------- */

  /**
   * Create the "Progress Craft" use-activity on this craft's item.
   * @param {Item5e} item  The in-progress craft item.
   * @returns {Promise<void>}
   */
  async createActivity(item) {
    const data = {
      _id: this.activityId,
      name: _loc("SIMPLE_SHOP_CRAFT_5E.Craft.ProgressActivityName"),
      description: { chatFlavor: this.#progressLabel() },
      activation: { type: "special", value: null }
    };
    const activity = item.system.activities?.get(this.activityId);
    if ( activity && !this.#activityNeedsUpdate(activity, data) ) return;
    await item.createActivity(ACTIVITY_TYPE, data, { renderSheet: false });
  }

  /* -------------------------------------------- */

  /**
   * Finish one run of this craft: add the target item — merged into an existing matching item if the actor
   * already has one, otherwise created — then reset the in-progress item for the next run or delete it after
   * the last, and post an info message.
   * @param {Item5e} item  The in-progress craft item.
   * @returns {Promise<void>}
   */
  async complete(item) {
    const actor = item.actor;
    if ( !actor ) return;

    const fullItem = await this.#resolveTarget();
    if ( !fullItem ) return;

    const itemData = game.items.fromCompendium(fullItem, { clearFolder: true });
    if ( fullItem.type !== "container" ) itemData.system.quantity = this.targetQuantity;

    const existing = findStack(actor, fullItem);
    if ( existing ) {
      await actor.updateEmbeddedDocuments("Item", [
        { _id: existing.id, "system.quantity": existing.system.quantity + itemData.system.quantity }
      ]);
    } else if ( fullItem.type === "container" ) {
      const copies = Array.from({ length: this.targetQuantity }, () => fullItem);
      const toCreate = await Item.implementation.createWithContents(copies);
      await actor.createEmbeddedDocuments("Item", toCreate, { keepId: true });
    } else {
      const toCreate = [itemData];
      if ( this.targetItem.generated ) {
        itemData._id = foundry.utils.randomID();
        toCreate.push(...await new EnchantedItemBlueprint(this.targetItem.generated)
          .collectRiderItems(`${actor.uuid}.Item.${itemData._id}`));
      }
      await actor.createEmbeddedDocuments("Item", toCreate, { keepId: true });
    }
    if ( this.remaining > 1 ) {
      const share = (this.remaining - 1) / this.remaining;
      await item.update({
        "system.price.value": (item.system.price.value * share).toNearest(0.01),
        "system.weight.value": (item.system.weight.value * share).toNearest(0.01)
      });
      this.updateSource({ remaining: this.remaining - 1, progress: 0 });
      await this.#saveProgress(item);
    } else {
      await item.delete();
    }

    await ChatMessage.create({
      content: `<p>${_loc("SIMPLE_SHOP_CRAFT_5E.Craft.CompleteMessage", {
        name: foundry.utils.escapeHTML(fullItem.name), actor: foundry.utils.escapeHTML(actor.name)
      })}</p>`,
      speaker: ChatMessage.getSpeaker({ actor }),
      whisper: game.users.filter(u => actor.testUserPermission(u, "OWNER"))
    });
  }

  /* -------------------------------------------- */
  /*  Helpers                                     */
  /* -------------------------------------------- */

  /**
   * Determine whether a live activity's definition has drifted from its intended values.
   * @param {Activity} activity  The activity as currently stored on the item.
   * @param {object} data        The intended activity data, as passed to `Item5e#createActivity()`.
   * @returns {boolean}
   */
  #activityNeedsUpdate(activity, data) {
    return (activity.name !== data.name)
      || (activity.description.chatFlavor !== data.description.chatFlavor)
      || (activity.activation.type !== data.activation.type)
      || (activity.activation.value !== data.activation.value)
      || (activity.consumption?.targets?.length > 0);
  }

  /* -------------------------------------------- */

  /**
   * Resolve the actor's remaining crafting hours for today, counting the hours of pending sessions on all of
   * its items and capped by this craft's own remaining progress.
   * @param {Actor5e|null} actor
   * @returns {{ dailyMax: number, workedToday: number, remainingToday: number, max: number }}
   */
  #remainingBudget(actor) {
    const dailyMax = maxHoursPerWorkday();
    const pendingHours = actor?.items.reduce((sum, i) => sum + (i.getFlag(MODULE_ID, "craft")?.pendingHours ?? 0), 0) ?? 0;
    const workedToday = (actor?.getFlag(MODULE_ID, "hoursWorkedToday") ?? 0) + pendingHours;
    const remainingToday = Math.max(0, dailyMax - workedToday);
    return { dailyMax, workedToday, remainingToday, max: Math.min(remainingToday, this.totalHours - this.progress) };
  }

  /* -------------------------------------------- */

  /**
   * List the characters that can assist this craft: those meeting its recipe's proficiency requirements who have
   * workday hours left. Empty if assistants are disabled.
   * @param {Actor5e} crafter  The crafting actor.
   * @returns {{ uuid: string, name: string, remaining: number }[]}
   */
  #assistants(crafter) {
    const recipe = Recipe.get(this.recipeId);
    if ( !recipe || !game.settings.get(MODULE_ID, SETTING_KEYS.ASSISTANTS_ENABLED) ) return [];
    return game.actors
      .filter(a => (a.type === "character") && (a !== crafter) && a.visible
        && recipe.checkProficiency(a, { workshopClaimed: true }).eligible)
      .map(a => ({ uuid: a.uuid, name: a.name, remaining: this.#remainingBudget(a).remainingToday }))
      .filter(a => a.remaining > 0);
  }

  /* -------------------------------------------- */

  /**
   * Resolve the item this craft produces, notifying the user if it can't be found.
   * @returns {Promise<Item5e|null>}  The target item, or a scroll of the chosen spell.
   */
  async #resolveTarget() {
    let item;
    if ( this.spellUuid ) {
      const spell = await fromUuid(this.spellUuid);
      item = spell ? await createSpellScroll(spell, this.scrollValues) : null;
    } else {
      const [resolved] = await ShopItemEntry.resolveMany([this.targetItem]);
      item = resolved.item?.uuid ? await fromUuid(resolved.item.uuid) : resolved.item;
    }
    if ( !item ) ui.notifications.error("SIMPLE_SHOP_CRAFT_5E.CraftCard.MissingItem", { localize: true });
    return item;
  }

  /* -------------------------------------------- */

  /**
   * Persist this craft's state to its item: the activity's chat flavor, the flag, and the progress block
   * in the description.
   * @param {Item5e} item  The in-progress craft item.
   * @returns {Promise<void>}
   */
  async #saveProgress(item) {
    await item.system.activities.get(this.activityId)?.update({ "description.chatFlavor": this.#progressLabel() });
    await item.update({
      [`flags.${MODULE_ID}.craft`]: this.toObject(),
      "system.description.value": this.applyProgressDescription(item.system.description.value ?? "")
    });
  }

  /* -------------------------------------------- */

  /**
   * Format this craft's progress as a localized duration ratio, e.g. "2h 30min/8h".
   * @returns {string}
   */
  #progressLabel() {
    const flavor = (this.remaining > 1) ? "ProgressActivityFlavorBatch" : "ProgressActivityFlavor";
    return _loc(`SIMPLE_SHOP_CRAFT_5E.Craft.${flavor}`, {
      progress: formatDuration(this.progress), total: formatDuration(this.totalHours), remaining: this.remaining
    });
  }

}
