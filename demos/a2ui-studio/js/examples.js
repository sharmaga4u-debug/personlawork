// Built-in examples. All use the official A2UI v1.0 basic catalog. "mistakes" is wrong on purpose.
const CAT = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
const V = "v1.0";

export const EXAMPLES = {
  hello: {
    title: "Hello card",
    messages: [
      { version: V, createSurface: { surfaceId: "hello", catalogId: CAT, components: [
        { id: "root", component: "Card", child: "col" },
        { id: "col", component: "Column", children: ["title", "body", "row"] },
        { id: "title", component: "Text", text: "## Hello from A2UI" },
        { id: "body", component: "Text", text: "This card is **JSON**, drawn by a small renderer. Edit the messages on the left and press *Run*." },
        { id: "row", component: "Row", children: ["ic", "btn"], align: "center" },
        { id: "ic", component: "Icon", name: "star" },
        { id: "btn_l", component: "Text", text: "Say hi" },
        { id: "btn", component: "Button", child: "btn_l", variant: "primary", action: { event: { name: "sayHi", context: { from: "studio" } } } },
      ] } },
    ],
  },
  form: {
    title: "Form with checks",
    messages: [
      { version: V, createSurface: { surfaceId: "signup", catalogId: CAT, sendDataModel: true, components: [
        { id: "root", component: "Column", children: ["h", "name", "email", "plan", "agree", "go"] },
        { id: "h", component: "Text", text: "## Join the waiting list" },
        { id: "name", component: "TextField", label: "Name", value: { path: "/user/name" },
          checks: [{ condition: { call: "required", args: { value: { path: "/user/name" } } }, message: "Please enter your name" }] },
        { id: "email", component: "TextField", label: "E-mail", value: { path: "/user/email" },
          checks: [{ condition: { call: "email", args: { value: { path: "/user/email" } } }, message: "Enter a valid e-mail" }] },
        { id: "plan", component: "ChoicePicker", label: "Plan", displayStyle: "chips", variant: "mutuallyExclusive",
          options: [{ label: "Free", value: "free" }, { label: "Team", value: "team" }], value: { path: "/user/plan" } },
        { id: "agree", component: "CheckBox", label: "Send me updates", value: { path: "/user/updates" } },
        { id: "go_l", component: "Text", text: "Join" },
        { id: "go", component: "Button", child: "go_l", variant: "primary", action: { event: { name: "join" } },
          checks: [
            { condition: { call: "required", args: { value: { path: "/user/name" } } }, message: "Name missing" },
            { condition: { call: "email", args: { value: { path: "/user/email" } } }, message: "E-mail missing" },
          ] },
      ], dataModel: { user: { name: "", email: "", plan: ["free"], updates: true } } } },
    ],
  },
  list: {
    title: "List template + live update",
    messages: [
      { version: V, createSurface: { surfaceId: "orders", catalogId: CAT, components: [
        { id: "root", component: "Column", children: ["h", "list", "total"] },
        { id: "h", component: "Text", text: "## Today's orders" },
        { id: "list", component: "List", children: { componentId: "item", path: "/orders" } },
        { id: "item", component: "Card", child: "item_row" },
        { id: "item_row", component: "Row", children: ["item_name", "item_price"], justify: "spaceBetween" },
        { id: "item_name", component: "Text", text: { path: "name" } },
        { id: "item_price", component: "Text", text: { call: "formatCurrency", args: { value: { path: "price" }, currency: "INR" } } },
        { id: "total", component: "Text", text: { call: "formatString", args: { value: "${/count} orders so far" } }, variant: "caption" },
      ], dataModel: { orders: [{ name: "Masala dosa", price: 80 }, { name: "Filter coffee", price: 30 }], count: 2 } } },
      { version: V, updateDataModel: { surfaceId: "orders", path: "/orders/2", value: { name: "Idli (2)", price: 50 } } },
      { version: V, updateDataModel: { surfaceId: "orders", path: "/count", value: 3 } },
    ],
  },
  mistakes: {
    title: "With mistakes (to see the checks)",
    messages: [
      { version: V, createSurface: { surfaceId: "oops", catalogId: CAT, components: [
        { id: "root", component: "Column", children: ["t", "missing"] },
        { id: "t", component: "Text", text: "Two mistakes below, and one in the next message." },
        { id: "ic", component: "Icon", name: "rocket" },
        { id: "b", component: "Button", child: "t" },
      ] } },
      { version: V, updateDataModel: { surfaceId: "nope", path: "/x", value: 1 } },
    ],
  },
};
