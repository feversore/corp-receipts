import assets from 'receipt-build-assets'
import { webGateway } from './gateway.mjs'

export default {
  async fetch(request, env) {
    const {pathname,origin} = new URL(request.url)
    if (pathname.startsWith('/api/web/')) return webGateway(request, env)
    if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405})
    if (pathname==='/') return Response.redirect(origin+'/web/',302)
    const filename = pathname==='/web/' || pathname==='/web/preview.html' ? '/web/index.html' : pathname
    const asset = assets[filename]
    if (!asset || !Object.hasOwn(assets,filename)) return new Response(null,{status:404})
    const bytes= request.method==='HEAD' ? null : Uint8Array.from(atob(asset.body),ch=>ch.charCodeAt(0))
    return new Response(bytes,{headers:{'content-type':asset.type,'x-content-type-options':'nosniff',
      'cache-control':asset.type.startsWith('text/html')?'no-cache':'public, max-age=600'}})
  }
}
