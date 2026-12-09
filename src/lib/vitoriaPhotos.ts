// Fotografias de Vitória (ES) com licença livre, baixadas do Wikimedia Commons.
// Créditos completos em src/lib/photoCredits.json e na página /creditos.
export type VitoriaPhotoName =
  | 'skyline-noite' | 'terceira-ponte' | 'curva-da-jurema' | 'palacio-anchieta'
  | 'catedral' | 'baia-veleiros' | 'pedra-da-cebola' | 'ilha-do-boi';

export const vitoriaPlaces: Record<VitoriaPhotoName, string> = {
  'skyline-noite': 'Terceira Ponte e a orla à noite',
  'terceira-ponte': 'Terceira Ponte',
  'curva-da-jurema': 'Curva da Jurema',
  'palacio-anchieta': 'Palácio Anchieta',
  catedral: 'Catedral Metropolitana',
  'baia-veleiros': 'Baía de Vitória',
  'pedra-da-cebola': 'Parque Pedra da Cebola',
  'ilha-do-boi': 'Ilha do Boi',
};

// Ponto focal de cada foto, para recortes em faixas baixas e largas.
const focus: Record<VitoriaPhotoName, string> = {
  'skyline-noite': '50% 45%', 'terceira-ponte': '50% 55%', 'curva-da-jurema': '50% 30%', 'palacio-anchieta': '50% 35%',
  catedral: '50% 40%', 'baia-veleiros': '50% 8%', 'pedra-da-cebola': '50% 40%', 'ilha-do-boi': '50% 45%',
};

export function vitoriaPhoto(name: VitoriaPhotoName) {
  const url = (w: number) => `/imagem/vitoria/${name}-${w}.webp`;
  return { src: url(1280), srcSet: `${url(640)} 640w, ${url(1280)} 1280w, ${url(1920)} 1920w`, place: vitoriaPlaces[name], focus: focus[name] };
}

// Paisagens que se alternam nas páginas de detalhe, pela turma.
export const detailScenes: VitoriaPhotoName[] = ['palacio-anchieta', 'baia-veleiros', 'catedral', 'pedra-da-cebola', 'ilha-do-boi', 'curva-da-jurema'];
