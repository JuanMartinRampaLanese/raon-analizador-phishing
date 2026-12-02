const lista = (valores: string) => new Set(valores.split(" "));

export const casillasGratuitas = lista(
  "gmail.com googlemail.com hotmail.com hotmail.es outlook.com outlook.es live.com msn.com yahoo.com yahoo.es yahoo.com.ar icloud.com me.com proton.me protonmail.com adinet.com.uy",
);
export const acortadores = lista(
  "bit.ly tinyurl.com t.co cutt.ly is.gd ow.ly rebrand.ly s.id rb.gy shorturl.at t.ly tiny.cc lnkd.in buff.ly qrco.de goo.su",
);
export const redirectores = lista(
  "list-manage.com mailchimp.com sendgrid.net mandrillapp.com rs6.net hubspotlinks.com exct.net sparkpostmail.com mjt.lu awstrack.me klclick.com mlsend.com createsend.com",
);
export const ejecutables = lista(
  ".exe .scr .com .pif .bat .cmd .js .jse .vbs .vbe .wsf .wsh .ps1 .psm1 .hta .msi .msp .msix .msixbundle .appx .appxbundle .appinstaller .jar .lnk .url .scf .reg .cpl .dll .iso .img .vhd .vhdx .one .xll .application .chm .library-ms .apk .dmg .pkg .sh",
);
export const macros = lista(
  ".docm .dotm .xlsm .xltm .xlam .xlsb .pptm .potm .ppsm .ppam .sldm",
);
export const paginas = lista(".html .htm .shtml .xhtml .mht .mhtml");
export const comprimidos = lista(
  ".zip .rar .7z .gz .tgz .tar .cab .arj .ace .xz .bz2 .z",
);
export const documentos = lista(".pdf .jpg .jpeg .png .gif .txt");
export const terminacionesEnganosas = lista("zip mov");
const plataformas = [
  ...[
    "forms.office.com",
    "*.sharepoint.com",
    "*.onmicrosoft.com",
    "onedrive.live.com",
    "1drv.ms",
  ].map((patron) => ({ patron, marca: "microsoft" })),
  ...[
    "sites.google.com",
    "docs.google.com/forms",
    "forms.gle",
    "storage.googleapis.com",
  ].map((patron) => ({ patron, marca: "google" })),
  ..."*.web.app *.firebaseapp.com *.pages.dev *.workers.dev *.r2.dev *.netlify.app *.vercel.app *.github.io *.glitch.me *.weebly.com *.wixsite.com *.wordpress.com *.blogspot.com *.webflow.io *.framer.website *.notion.site *.typeform.com *.jotform.com *.s3.amazonaws.com *.blob.core.windows.net *.azurewebsites.net *.herokuapp.com ipfs.io *.ipfs.dweb.link"
    .split(" ")
    .map((patron) => ({ patron, marca: null })),
];

export function plataforma(host: string, ruta: string) {
  return plataformas.find(({ patron }) => {
    const [dominio, prefijo] = patron.split("/");
    const coincide = dominio.startsWith("*.")
      ? host.endsWith(dominio.slice(1))
      : dominio === host;
    return (
      coincide &&
      (!prefijo ||
        ruta === "/" + prefijo ||
        ruta.startsWith("/" + prefijo + "/"))
    );
  });
}

export function extensionPeligrosa(extension: string): boolean {
  return (
    ejecutables.has(extension) ||
    macros.has(extension) ||
    paginas.has(extension)
  );
}
