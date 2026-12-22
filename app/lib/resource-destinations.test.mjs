import test from "node:test";
import assert from "node:assert/strict";
import {
  adminDestination,
  storefrontDestinations,
  groupStorePreviews,
  previewLanguageName,
  resolveStorefrontPreview,
  previewUnavailableMessage,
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

test("12V.1 lists original and selected published languages, not every published language", () => {
  const s=sample();
  s.shopLocales.push({locale:"fr",primary:false,published:true},{locale:"de",primary:false,published:false});
  s.markets.nodes[0].webPresences.nodes[0].rootUrls.push(
    {locale:"en",url:"https://shop.example/en-gb/"},
    {locale:"en",url:"https://us.example/en-us/"},
    {locale:"fr",url:"https://shop.example/fr/"},
    {locale:"de",url:"https://shop.example/de/"},
  );
  const en=storefrontDestinations(s,gid,"en");
  assert.deepEqual(en.map(x=>x.locale),["it","en","en"]);
  assert.deepEqual(storefrontDestinations(s,gid,"de").map(x=>x.locale),["it"]);
  assert.deepEqual(storefrontDestinations(s,gid,"fr").map(x=>x.locale),["it","fr"]);
});
test("12V.1 groups exact URLs by language and displays actual market prefixes only",()=>{
  const links=[
    {locale:"it",url:"https://shop.example/blogs/storie/ceramica"},
    {locale:"en",url:"https://us.example/en-us/blogs/stories/ceramics"},
    {locale:"en",url:"https://shop.example/en-gb/blogs/stories/ceramics"},
    {locale:"en",url:"https://shop.example/en-gb/blogs/stories/ceramics"},
  ];
  const groups=groupStorePreviews(links,gid);
  assert.deepEqual(groups.map(g=>[g.locale,g.links.map(l=>l.label)]),[
    ["it",["shop.example"]],["en",["us.example/en-us","shop.example/en-gb"]]
  ]);
  assert.deepEqual(groups.flatMap(g=>g.links.map(l=>l.url)),links.slice(0,3).map(l=>l.url));
  assert.equal(previewLanguageName("en",true),"Inglese (EN)");
  assert.equal(previewLanguageName("it",true),"Italiano (IT)");
});
test("12V.1 ignores invalid unsafe preview entries and does not manufacture alternatives",()=>{
  assert.deepEqual(groupStorePreviews([
    {locale:"en",url:"javascript:void(0)"},{locale:"en",url:"http://example.test/blogs/a/b"},
    {locale:"en",url:"https://user:password@example.test/blogs/a/b"},
    {locale:"en",url:"https://example.test/blogs/a/b?secret=1"},null,
  ],gid),[]);
  assert.deepEqual(groupStorePreviews([],gid),[]);
});

test("12X.1 diagnoses a product without a public URL and never invents previews",()=>{
  const s=sample();
  const id="gid://shopify/Product/123";
  Object.assign(s.node,{id,__typename:"Product",onlineStoreUrl:null});
  assert.deepEqual(resolveStorefrontPreview(s,id,"en"),{links:[],reason:"PRODUCT_NO_ONLINE_STORE_URL"});
  s.node.onlineStoreUrl="https://shop.example/products/ceramica";
  const result=resolveStorefrontPreview(s,id,"en");
  assert.deepEqual(result,{links:[
    {locale:"it",url:"https://shop.example/products/ceramica"},
    {locale:"en",url:"https://us.example/en-us/products/ceramics"}
  ],reason:null});
  s.node.onlineStoreUrl="javascript:alert(1)";
  assert.deepEqual(resolveStorefrontPreview(s,id,"en"),{links:[],reason:"PRODUCT_NO_ONLINE_STORE_URL"});
});

test("12X.1 distinguishes missing resources and unpublished content",()=>{
  for(const [mutate,reason] of [
    [s=>s.node=null,"RESOURCE_UNAVAILABLE"],
    [s=>s.node.id+="4","RESOURCE_UNAVAILABLE"],
    [s=>s.node.isPublished=false,"RESOURCE_NOT_PUBLISHED"],
  ]){
    const s=sample();mutate(s);
    assert.deepEqual(resolveStorefrontPreview(s,gid,"en"),{links:[],reason});
  }
});

test("12X.1 explains unavailable target language without suppressing original links",()=>{
  for(const [mutate,reason] of [
    [s=>s.shopLocales.pop(),"LOCALE_UNAVAILABLE"],
    [s=>s.shopLocales[1].published=false,"LOCALE_UNPUBLISHED"],
    [s=>s.markets=undefined,"MARKET_DATA_UNAVAILABLE"],
    [s=>s.markets.nodes[0].status="DRAFT","MARKET_URL_UNAVAILABLE"],
    [s=>s.markets.nodes[0].webPresences.nodes[0].rootUrls[0].url="javascript:void(0)","MARKET_URL_UNAVAILABLE"],
    [s=>s.node.translations[0].value="../escape","HANDLE_UNAVAILABLE"],
  ]){
    const s=sample();mutate(s);
    assert.deepEqual(resolveStorefrontPreview(s,gid,"en"),{
      links:[{locale:"it",url:"https://shop.example/blogs/storie/ceramica"}],reason
    });
  }
});
test("12X.1 detects duplicate public URL when it cannot identify a distinct target preview",()=>{
  const s=sample();
  s.node.translations=[];s.node.blog.translations=[];
  s.markets.nodes[0].webPresences.nodes[0].rootUrls[0].url="https://shop.example/";
  assert.deepEqual(resolveStorefrontPreview(s,gid,"en"),{
    links:[{locale:"it",url:"https://shop.example/blogs/storie/ceramica"}],reason:"LOCALE_URL_AMBIGUOUS"
  });
});
test("12X.1 localized diagnostics never display unknown reason payloads",()=>{
  assert.match(previewUnavailableMessage("PRODUCT_NO_ONLINE_STORE_URL",true),/Negozio online/);
  assert.match(previewUnavailableMessage("PRODUCT_NO_ONLINE_STORE_URL",false),/Online Store/);
  assert.match(previewUnavailableMessage("LOCALE_UNPUBLISHED",true),/lingua selezionata/);
  assert.equal(previewUnavailableMessage("constructor",false),"No public preview for the selected language.");
  assert.equal(previewUnavailableMessage(null,true),"Anteprima pubblica non disponibile per la lingua selezionata.");
});
