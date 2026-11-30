import SiteBlocks from '@/components/site-blocks';
import AdvertiserSignup from '@/components/advertiser-signup';
import { getSite } from '@/lib/site-server';
import { featuredFor } from '@/lib/site-featured';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Anuncia con Mi Casa', description: 'Crea tu cuenta de agente, agencia o desarrolladora.' };

/** Registro de anunciantes (tarjeta fija) y debajo el contenido que edita el admin. */
export default async function Anunciar() {
  const site = await getSite();
  const blocks = site.pages.anunciar || [];
  return <main className="site-page"><AdvertiserSignup /><SiteBlocks blocks={blocks} site={site} featured={await featuredFor(blocks)} /></main>;
}
