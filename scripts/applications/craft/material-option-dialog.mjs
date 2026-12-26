import { ANY_VALUE } from "../../config.mjs";
import { RecipeMaterial } from "../../data/recipe-data.mjs";
import { currencyValueField, itemTypeOptions, subtypeOptions } from "../../utils.mjs";

const { Application5e } = game.dnd5e.applications.api;

/**
 * Dialog to edit an option of a material: the identifier of an item, the type, subtype and rarities of a rule, or
 * the amount of currency, together with the crafting value. Autosaves on every change.
 * @param {object} options
 * @param {object} options.option                    Option to edit.
 * @param {boolean} [options.ignoreCraftValue=false]  Whether the recipe has no material value.
 * @param {{ identifier?: string, price?: number }} [options.placeholders]  Values of the item the option uses.
 * @param {(option: object) => { name: string, img: string }} options.describe  Gets the name and icon the option
 *   has without an override.
 * @param {(option: object) => Promise<void>|void} options.onSubmit  Callback receiving the edited option, without
 *   its quantity.
 */
export default class MaterialOptionDialog extends Application5e {
  constructor(options={}) {
    super(options);
    this.#option = foundry.utils.deepClone(options.option);
    delete this.#option.quantity;
  }

  /* -------------------------------------------- */

  /** @override */
  static DEFAULT_OPTIONS = {
    id: "material-option-dialog-{id}",
    classes: ["simple-shop-craft-5e", "material-option-dialog", "config-sheet", "standard-form"],
    tag: "form",
    position: { width: 400 },
    form: { handler: MaterialOptionDialog.#onSubmit, submitOnChange: true, closeOnSubmit: false },
    option: null,
    ignoreCraftValue: false,
    placeholders: {},
    describe: null,
    onSubmit: null
  };

  /* -------------------------------------------- */

  /** @override */
  static PARTS = {
    content: { template: "modules/simple-shop-craft-5e/templates/shared/config-dialog-content.hbs" }
  };

  /* -------------------------------------------- */

  /**
   * The option being edited, with the changes made so far.
   * @type {object}
   */
  #option;

  /* -------------------------------------------- */

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.legend = this.options.window.title;
    const schema = RecipeMaterial.schema.fields.options.element.fields;
    const { name, img } = this.options.describe(this.#option);
    context.fields = [
      {
        field: schema.name, name: "name", value: this.#option.name, label: _loc("DOCUMENT.FIELDS.name.label"),
        placeholder: name
      },
      {
        field: schema.img, name: "img", value: this.#option.img,
        label: _loc("SIMPLE_SHOP_CRAFT_5E.ShopEditor.Icon"), placeholder: img
      },
      ...this.#getFields()
    ];
    return context;
  }

  /* -------------------------------------------- */

  /**
   * Prepare the fields to edit the option.
   * @returns {object[]}
   */
  #getFields() {
    const option = this.#option;
    const { ignoreCraftValue, placeholders } = this.options;
    const schema = RecipeMaterial.schema.fields.options.element.fields;
    const value = (label, placeholder, hint) => currencyValueField({
      label, hint, placeholder, field: schema.value, valueName: "value.value", value: option.value?.value,
      denominationName: "value.denomination", denomination: option.value?.denomination
    });
    if ( option.currency ) return [value(_loc("DND5E.Amount"))];
    if ( !option.criteria ) {
      return [
        ...(option.uuid ? [{
          field: schema.uuid, name: "uuid", value: option.uuid,
          label: _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.MaterialUuid"),
          hint: _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.MaterialUuidHint"),
          input: (field, config) => foundry.applications.fields.createTextInput({ ...config, readonly: true })
        }] : []),
        {
          field: schema.identifierOverride, name: "identifierOverride", value: option.identifierOverride,
          placeholder: placeholders.identifier, label: _loc("DND5E.Identifier"),
          hint: _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.ChangeIdentifierHint")
        },
        ...(ignoreCraftValue ? [] : [value(_loc("DND5E.Price"), String(placeholders.price ?? 0))])
      ];
    }
    const { type, subtype, rarities } = option.criteria;
    const subtypes = type ? subtypeOptions([type]) : [];
    const any = { value: ANY_VALUE, label: _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.MaterialCriteriaAny") };
    return [
      {
        field: schema.criteria.fields.type, name: "criteria.type", value: type,
        label: _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.MaterialCriteriaType"),
        options: [
          { value: "", label: _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.MaterialCriteriaChooseType") },
          ...itemTypeOptions()
        ]
      },
      ...(subtypes.length ? [{
        field: schema.criteria.fields.subtype, name: "criteria.subtype", value: subtype,
        label: _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.MaterialCriteriaSubtype"),
        options: [{ ...any, value: "" }, ...subtypes]
      }] : []),
      ...(type ? [{
        field: schema.criteria.fields.rarities, name: "criteria.rarities", label: _loc("DND5E.Rarity"),
        value: rarities?.length ? rarities.map(r => r || "mundane") : [ANY_VALUE],
        options: [
          any,
          { value: "mundane", label: _loc("SIMPLE_SHOP_CRAFT_5E.ShopEditor.GenerateItemMundane") },
          ...Object.entries(CONFIG.DND5E.itemRarity)
            .filter(([value]) => value !== "artifact")
            .map(([value, label]) => ({ value, label: label.capitalize() }))
        ]
      }] : []),
      value(_loc("DND5E.Price"), undefined, _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.MaterialRuleValueHint"))
    ];
  }

  /* -------------------------------------------- */
  /*  Event Listeners and Handlers                */
  /* -------------------------------------------- */

  /** @inheritDoc */
  _onChangeForm(formConfig, event) {
    super._onChangeForm(formConfig, event);
    if ( !["criteria.type", "criteria.rarities"].includes(event.target.name) ) return;
    this.render({ parts: ["content"] });
  }

  /* -------------------------------------------- */

  /**
   * Copy the values of the form into the option.
   * @param {object} object  Data of the form.
   */
  #collect(object) {
    const data = foundry.utils.expandObject(object);
    const option = this.#option;
    const { type, rarities } = option.criteria ?? {};
    foundry.utils.mergeObject(option, data);
    if ( "identifierOverride" in data ) {
      option.identifierOverride = game.dnd5e.utils.formatIdentifier(data.identifierOverride ?? "");
    }
    if ( data.criteria ) {
      if ( option.criteria.type !== type ) option.criteria.subtype = "";
      const selected = data.criteria.rarities ?? [];
      const cleared = rarities?.length && selected.includes(ANY_VALUE);
      option.criteria.rarities = cleared ? []
        : selected.filter(r => r !== ANY_VALUE).map(r => (r === "mundane") ? "" : r);
    }
  }

  /* -------------------------------------------- */

  /**
   * Handle saving the changed option.
   * @this {MaterialOptionDialog}
   * @param {Event} event                Triggering submit event.
   * @param {HTMLFormElement} form       The submitted form.
   * @param {FormDataExtended} formData  Data from the form.
   */
  static async #onSubmit(event, form, formData) {
    this.#collect(formData.object);
    await this.options.onSubmit(this.#option);
  }
}
