export const inviteLink = (code: string, password: string | null) =>
  `${location.origin}${location.pathname}?sala=${code}${password ? `#clave=${password}` : ''}`;

/** La clave viaja en el fragmento (#), que el navegador nunca envía al servidor. */
export function readInvite() {
  return {
    code: new URLSearchParams(location.search).get('sala') ?? '',
    password: new URLSearchParams(location.hash.slice(1)).get('clave') ?? '',
  };
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Sin HTTPS (p. ej. jugando por la IP de casa) no hay API de portapapeles.
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const done = document.execCommand('copy');
    area.remove();
    return done;
  }
}
