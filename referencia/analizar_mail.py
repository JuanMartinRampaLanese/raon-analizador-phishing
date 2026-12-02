#!/usr/bin/env python3
"""Analizador de mails sospechosos (phishing) a partir de un archivo .eml.

Revisa los resultados de SPF/DKIM/DMARC, remitentes que no coinciden, enlaces
engañosos, adjuntos peligrosos y frases típicas de estafa, y da un puntaje de
riesgo de 0 a 100. No abre enlaces ni ejecuta adjuntos.

Cómo obtener el .eml: en Gmail, "Mostrar original" > "Descargar original";
en Outlook, arrastrar el mail a una carpeta o "Guardar como".

Uso:
    python analizar_mail.py mail.eml
"""
from __future__ import annotations

import argparse
import ipaddress
import re
from dataclasses import dataclass, field
from email import policy
from email.message import EmailMessage
from email.parser import BytesParser
from email.utils import parseaddr
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse

from comun import Hallazgo, imprimir

AREA = "Mail"
ACORTADORES = {"bit.ly", "tinyurl.com", "t.co", "cutt.ly", "is.gd", "ow.ly", "rebrand.ly", "goo.gl", "shorturl.at", "rb.gy"}
EXT_PELIGROSAS = {".exe", ".scr", ".js", ".jse", ".vbs", ".bat", ".cmd", ".ps1", ".msi", ".hta", ".lnk", ".jar", ".pif"}
EXT_MACROS = {".docm", ".xlsm", ".pptm"}
EXT_COMPRIMIDOS = {".zip", ".rar", ".7z", ".iso", ".img"}
PALABRAS_GANCHO = ("urgente", "inmediat", "suspendid", "bloquead", "verifique", "verificá", "verificar",
                   "contraseña", "clave", "vencid", "último aviso", "ultimo aviso", "transferencia",
                   "cambio de cuenta", "deuda", "multa", "premio", "ganador")
_URL = re.compile(r"https?://[^\s<>\"')]+", re.I)
_DOMINIO = re.compile(r"(?:https?://)?((?:[a-z0-9-]+\.)+[a-z]{2,})", re.I)


@dataclass
class Analisis:
    puntaje: int
    nivel: str
    hallazgos: list[Hallazgo] = field(default_factory=list)


class _Enlaces(HTMLParser):
    """Junta los pares (href, texto visible) de las etiquetas <a>."""

    def __init__(self) -> None:
        super().__init__()
        self.enlaces: list[tuple[str, str]] = []
        self._href: str | None = None
        self._texto: list[str] = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self._href = dict(attrs).get("href") or ""
            self._texto = []

    def handle_data(self, data):
        if self._href is not None:
            self._texto.append(data)

    def handle_endtag(self, tag):
        if tag == "a" and self._href is not None:
            self.enlaces.append((self._href, "".join(self._texto).strip()))
            self._href = None


def dominio_registrable(host: str) -> str:
    """Aproxima el dominio 'dueño' de un host: www.banco.com.uy -> banco.com.uy, mail.google.com -> google.com.

    Es una heurística (no usa la Public Suffix List), suficiente para comparar dominios en mails.
    """
    etiquetas = host.lower().strip(".").split(".")
    if len(etiquetas) >= 3 and len(etiquetas[-1]) == 2 and len(etiquetas[-2]) <= 3:
        return ".".join(etiquetas[-3:])
    return ".".join(etiquetas[-2:])


def _dominio_de_direccion(texto: str) -> str:
    return parseaddr(texto)[1].rpartition("@")[2].lower()


def _host(url: str) -> str:
    if "://" not in url:
        url = "http://" + url
    try:
        return (urlparse(url).hostname or "").lower()
    except ValueError:
        return ""


def _es_ip(host: str) -> bool:
    try:
        ipaddress.ip_address(host)
        return True
    except ValueError:
        return False


def _resultados_autenticacion(mensaje: EmailMessage) -> dict[str, str]:
    resultados: dict[str, str] = {}
    for valor in mensaje.get_all("Authentication-Results", []):
        for mecanismo in ("spf", "dkim", "dmarc"):
            encontrado = re.search(rf"\b{mecanismo}=(\w+)", str(valor), re.I)
            if encontrado and mecanismo not in resultados:
                resultados[mecanismo] = encontrado.group(1).lower()
    if "spf" not in resultados and mensaje.get("Received-SPF"):
        resultados["spf"] = str(mensaje["Received-SPF"]).split()[0].lower()
    return resultados


def _partes(mensaje: EmailMessage) -> tuple[str, list[tuple[str, str]], list[str]]:
    """Devuelve (texto del cuerpo, enlaces, nombres de adjuntos)."""
    texto, enlaces, adjuntos = [], [], []
    for parte in mensaje.walk():
        if parte.is_multipart():
            continue
        nombre = parte.get_filename()
        if nombre or parte.get_content_disposition() == "attachment":
            adjuntos.append(nombre or "(sin nombre)")
            continue
        tipo = parte.get_content_type()
        if tipo not in ("text/plain", "text/html"):
            continue
        try:
            contenido = parte.get_content()
        except (LookupError, ValueError):
            contenido = parte.get_payload(decode=True).decode("utf-8", errors="replace")
        if tipo == "text/html":
            lector = _Enlaces()
            lector.feed(contenido)
            enlaces.extend(lector.enlaces)
            contenido = re.sub(r"<[^>]+>", " ", contenido)
        else:
            enlaces.extend((url, "") for url in _URL.findall(contenido))
        texto.append(contenido)
    return " ".join(texto), enlaces, adjuntos


def analizar(mensaje: EmailMessage) -> Analisis:
    puntos = 0
    hallazgos: list[Hallazgo] = []

    def sumar(cantidad: int, control: str, detalle: str, recomendacion: str = "") -> None:
        nonlocal puntos
        puntos += cantidad
        estado = "riesgo" if cantidad >= 20 else "revisar"
        hallazgos.append(Hallazgo(AREA, control, estado, detalle, recomendacion))

    nombre_visible, direccion = parseaddr(str(mensaje.get("From", "")))
    dominio_from = _dominio_de_direccion(direccion)

    # 1. Autenticación del remitente
    autenticacion = _resultados_autenticacion(mensaje)
    for mecanismo, peso in (("spf", 20), ("dkim", 15), ("dmarc", 30)):
        resultado = autenticacion.get(mecanismo)
        if resultado in ("fail", "softfail", "permerror"):
            sumar(peso, mecanismo.upper(), f"El chequeo {mecanismo.upper()} dio '{resultado}': el remitente no está verificado.")
        elif resultado in (None, "none", "neutral"):
            sumar(5, mecanismo.upper(), f"Sin resultado {mecanismo.upper()} ({resultado or 'no informado'}).")
    if autenticacion and all(autenticacion.get(m) == "pass" for m in ("spf", "dkim", "dmarc")):
        hallazgos.append(Hallazgo(AREA, "Autenticación", "bien", "SPF, DKIM y DMARC dieron 'pass'."))

    # 2. Remitentes que no coinciden
    if "@" in nombre_visible and _dominio_de_direccion(nombre_visible) != dominio_from:
        sumar(15, "Nombre visible", f"El nombre muestra '{nombre_visible}' pero el mail viene de {direccion}.")
    reply_to = _dominio_de_direccion(str(mensaje.get("Reply-To", "")))
    if reply_to and dominio_registrable(reply_to) != dominio_registrable(dominio_from):
        sumar(20, "Responder a", f"Las respuestas van a otro dominio ({reply_to}) y no a {dominio_from}.")
    return_path = _dominio_de_direccion(str(mensaje.get("Return-Path", "")))
    if return_path and dominio_registrable(return_path) != dominio_registrable(dominio_from):
        sumar(10, "Return-Path", f"El mail rebota hacia {return_path}, distinto del remitente.")

    texto, enlaces, adjuntos = _partes(mensaje)

    # 3. Enlaces
    puntos_enlaces, vistos = 0, set()
    for href, visible in enlaces:
        if href.lower().startswith(("mailto:", "tel:", "#")):
            continue
        destino = _host(href)
        if not destino:
            continue
        motivos = []
        if _es_ip(destino):
            motivos.append((15, "Enlace a una IP", f"{href} apunta a una dirección IP, no a un sitio con nombre."))
        if destino in ACORTADORES:
            motivos.append((10, "Enlace acortado", f"{href} oculta el destino real con un acortador."))
        mostrado = _DOMINIO.search(visible or "")
        if mostrado and "@" not in visible:
            host_mostrado = _host(mostrado.group(0))
            if host_mostrado and dominio_registrable(host_mostrado) != dominio_registrable(destino):
                motivos.append((25, "Enlace engañoso", f"Muestra '{visible}' pero lleva a {destino}."))
        for cantidad, control, detalle in motivos:
            if (control, destino) in vistos or puntos_enlaces >= 40:
                continue
            vistos.add((control, destino))
            puntos_enlaces += cantidad
            sumar(cantidad, control, detalle, "No hagas clic: entrá escribiendo la dirección oficial a mano.")

    # 4. Adjuntos
    for nombre in adjuntos:
        extensiones = [s.lower() for s in Path(nombre).suffixes]
        ultima = extensiones[-1] if extensiones else ""
        if ultima in EXT_PELIGROSAS:
            doble = " con doble extensión" if len(extensiones) > 1 else ""
            sumar(30, "Adjunto peligroso", f"'{nombre}' es un programa{doble}.", "No lo abras.")
        elif ultima in EXT_MACROS:
            sumar(20, "Adjunto con macros", f"'{nombre}' puede ejecutar macros.", "No habilites macros.")
        elif ultima in EXT_COMPRIMIDOS:
            sumar(10, "Adjunto comprimido", f"'{nombre}' puede esconder un programa adentro.")

    # 5. Frases de gancho
    contenido = f"{mensaje.get('Subject', '')} {texto}".lower()
    encontradas = [p for p in PALABRAS_GANCHO if p in contenido]
    if encontradas:
        sumar(min(5 * len(encontradas), 20), "Lenguaje de presión",
              "Usa frases típicas de estafa: " + ", ".join(encontradas) + ".")

    puntaje = min(puntos, 100)
    nivel = "ALTO" if puntaje >= 60 else "MEDIO" if puntaje >= 25 else "BAJO"
    return Analisis(puntaje, nivel, hallazgos)


def leer_eml(ruta: str | Path) -> EmailMessage:
    with open(ruta, "rb") as archivo:
        return BytesParser(policy=policy.default).parse(archivo)


def main() -> None:
    parser = argparse.ArgumentParser(description="Analiza un mail (.eml) y estima si es phishing.")
    parser.add_argument("archivo", help="ruta al archivo .eml")
    args = parser.parse_args()

    mensaje = leer_eml(args.archivo)
    resultado = analizar(mensaje)
    print(f"Asunto: {mensaje.get('Subject', '')}")
    print(f"De:     {mensaje.get('From', '')}")
    imprimir(resultado.hallazgos, "Hallazgos")
    print(f"\nPuntaje de riesgo: {resultado.puntaje}/100 -> {resultado.nivel}")
    if resultado.nivel != "BAJO":
        print("Recomendación: no hagas clic ni abras adjuntos. Confirmá por otro canal (teléfono o web oficial).")


if __name__ == "__main__":
    main()
