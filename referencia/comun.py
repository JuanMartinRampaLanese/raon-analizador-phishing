"""Utilidades compartidas por las herramientas del kit.

Cada herramienta devuelve una lista de `Hallazgo` con un estado tipo semáforo:
riesgo (rojo), revisar (amarillo) o bien (verde).
"""
from __future__ import annotations

import sys
from dataclasses import asdict, dataclass

ORDEN = {"riesgo": 0, "revisar": 1, "bien": 2}
ETIQUETAS = {"riesgo": "RIESGO", "revisar": "REVISAR", "bien": "BIEN"}
_COLORES = {"riesgo": "\033[31m", "revisar": "\033[33m", "bien": "\033[32m"}
_RESET = "\033[0m"


@dataclass
class Hallazgo:
    area: str
    control: str
    estado: str
    detalle: str
    recomendacion: str = ""

    def __post_init__(self) -> None:
        if self.estado not in ORDEN:
            raise ValueError(f"Estado inválido: {self.estado!r}")


def normalizar_dominio(texto: str) -> str:
    """Convierte 'https://www.ejemplo.com/contacto' en 'ejemplo.com'."""
    dominio = texto.strip().lower()
    for prefijo in ("https://", "http://"):
        if dominio.startswith(prefijo):
            dominio = dominio[len(prefijo):]
    dominio = dominio.split("/")[0].split(":")[0]
    if dominio.startswith("www."):
        dominio = dominio[4:]
    return dominio


def ordenar(hallazgos: list[Hallazgo]) -> list[Hallazgo]:
    return sorted(hallazgos, key=lambda h: ORDEN[h.estado])


def resumen(hallazgos: list[Hallazgo]) -> dict[str, int]:
    conteo = {estado: 0 for estado in ORDEN}
    for h in hallazgos:
        conteo[h.estado] += 1
    return conteo


def a_dict(hallazgos: list[Hallazgo]) -> list[dict]:
    return [asdict(h) for h in hallazgos]


def imprimir(hallazgos: list[Hallazgo], titulo: str | None = None, color: bool | None = None) -> None:
    """Muestra los hallazgos en consola, primero los más graves."""
    if color is None:
        color = sys.stdout.isatty()
    if titulo:
        print(f"\n{titulo}\n{'-' * len(titulo)}")
    for h in ordenar(hallazgos):
        etiqueta = f"[{ETIQUETAS[h.estado]}]".ljust(10)
        if color:
            etiqueta = f"{_COLORES[h.estado]}{etiqueta}{_RESET}"
        print(f"{etiqueta} {h.control}: {h.detalle}")
        if h.recomendacion and h.estado != "bien":
            print(f"{'':11}-> {h.recomendacion}")
