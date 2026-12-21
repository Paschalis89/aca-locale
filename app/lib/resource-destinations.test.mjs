import test from "node:test";
import assert from "node:assert/strict";
import {
  adminDestination,
  storefrontDestinations,
} from "./resource-destinations.ts";
const gid = "gid://shopify/Article/123";
const handle = (handle, en) => ({
  handle,
  translations: [{ key: "handle", value: en }],
});
function sample() {
  return {
    node: {
      id: gid,
      __typename: "Article",
      isPublished: true,
      ...handle("ceramica", "ceramics"),
      blog: handle("storie", "stories"),
    },
    shop: { primaryDomain: { url: "https://shop.example/" } },
    shopLocales: [
      { locale: "it", primary: true, published: true },
      { locale: "en", primary: false, published: true },
    ],
    markets: {
      nodes: [
        {
          status: "ACTIVE",
          webPresences: {
            nodes: [
              {
                rootUrls: [{ locale: "en", url: "https://us.example/en-us/" }],
              },
            ],
          },
        },
      ],
    },
  };
}
test("12K uses actual locale root and both translated handles", () => {
  assert.deepEqual(storefrontDestinations(sample(), gid, "en"), [
    { locale: "it", url: "https://shop.example/blogs/storie/ceramica" },
    { locale: "en", url: "https://us.example/en-us/blogs/stories/ceramics" },
  ]);
});
test("12K rejects unknown identities, drafts, unsafe paths and unavailable locales", () => {
  for (const mutate of [
    (s) => (s.node.isPublished = false),
    (s) => (s.node.id += "4"),
    (s) => (s.node.blog = undefined),
  ]) {
    const s = sample();
    mutate(s);
    assert.deepEqual(storefrontDestinations(s, gid, "en"), []);
  }
  for (const mutate of [
    (s) => (s.markets = undefined),
    (s) => (s.shopLocales[1].published = false),
    (s) => (s.markets.nodes[0].status = "DRAFT"),
    (s) => (s.node.translations[0].value = "../escape"),
    (s) =>
      (s.markets.nodes[0].webPresences.nodes[0].rootUrls[0].url =
        "javascript:void(0)"),
  ]) {
    const s = sample();
    mutate(s);
    assert.deepEqual(
      storefrontDestinations(s, gid, "en").map((x) => x.locale),
      ["it"],
    );
  }
});
test("12K routes for product, collection, blog and page", () => {
  for (const [kind, path] of [
    ["Product", "products"],
    ["Collection", "collections"],
    ["Blog", "blogs"],
    ["Page", "pages"],
  ]) {
    const s = sample();
    const id = "gid://shopify/" + kind + "/1";
    Object.assign(s.node, {
      __typename: kind,
      id,
      onlineStoreUrl: "https://shop.example/products/ceramica",
    });
    assert.equal(
      storefrontDestinations(s, id, "en")[1].url,
      "https://us.example/en-us/" + path + "/ceramics",
    );
    if (kind === "Product") {
      s.node.onlineStoreUrl = null;
      assert.deepEqual(storefrontDestinations(s, id, "en"), []);
    }
  }
});
test("12K admin URL accepts only canonical identities and authenticated Shopify domains", () => {
  const domain = "aca-store.myshopify.com";
  assert.equal(
    adminDestination(domain, "gid://shopify/OnlineStoreTheme/123"),
    "https://admin.shopify.com/store/aca-store/themes/123/editor",
  );
  assert.equal(
    adminDestination(domain, "gid://shopify/Collection/95"),
    "https://admin.shopify.com/store/aca-store/collections/95",
  );
  for (const id of [
    gid + "/other",
    gid + "?x=3",
    "gid://shopify/Metaobject/1",
    "gid://shopify/Product/0",
  ])
    assert.equal(adminDestination(domain, id), null);
  assert.equal(adminDestination(domain + ".evil.com", gid), null);
});
