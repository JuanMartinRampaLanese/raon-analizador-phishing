import { crearConsultas } from "../../../lib/consultas";
import { crearServicioDominios } from "../../../lib/servicio";
import { crearPostDominios } from "../../../lib/servicio/api";

export const runtime = "nodejs";
export const maxDuration = 10;

const post = crearPostDominios(crearServicioDominios(crearConsultas()));

export async function POST(request: Request) {
  return post(request);
}
