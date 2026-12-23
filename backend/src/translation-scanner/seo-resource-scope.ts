const kinds:Readonly<Record<string,string>>=Object.freeze({
 PRODUCT:'Product', COLLECTION:'Collection', ARTICLE:'Article', BLOG:'Blog', PAGE:'Page',
 METAOBJECT:'Metaobject', METAFIELD:'Metafield', MEDIA_IMAGE:'MediaImage',
});
export function isSeoScanResource(type:unknown,gid:unknown):gid is string{
 return typeof type==='string'&&Object.hasOwn(kinds,type)&&typeof gid==='string'&&
  new RegExp('^gid://shopify/'+kinds[type]+'/[1-9][0-9]{0,19}$').test(gid);
}
