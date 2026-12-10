// Photos of real Qualifica Vix classes, served from /public/imagem/cursos in two widths.
// Regenerate them with scripts/fotos-cursos.cjs after adding a photo to public/imagem/proficao.
export type CourseImage = { src: string; srcSet: string; local: boolean };

const local = (name: string): CourseImage => ({
  src: `/imagem/cursos/${name}-640.webp`,
  srcSet: `/imagem/cursos/${name}-640.webp 640w, /imagem/cursos/${name}-1200.webp 1200w`,
  local: true,
});

const unsplash = (id: string): CourseImage => {
  const url = (w: number) => `https://images.unsplash.com/${id}?auto=format&fit=crop&q=70&w=${w}`;
  return { src: url(640), srcSet: `${url(640)} 640w, ${url(1200)} 1200w`, local: false };
};

// Order matters: the first rule whose keywords appear in the course name or category wins.
// Fotos reais do programa (Qualifica Vix) e fotos livres de turmas brasileiras (créditos em /creditos).
const rules: [string[], () => CourseImage][] = [
  [['enfermag', 'saude', 'cuidador', 'socorro'], () => local('saude')],
  [['manicure', 'unha', 'pedicure'], () => local('manicure')],
  [['barbe', 'cabele', 'beleza', 'estetica', 'maquiag'], () => local('beleza')],
  [['confeit', 'bolo'], () => local('confeitaria')],
  [['panific', 'padaria', 'pao '], () => local('panificacao')],
  [['gastronom', 'cozinha', 'alimenta', 'salgad'], () => local('gastronomia')],
  [['painel', 'paineis', 'comando'], () => local('paineis-eletricos')],
  [['eletric', 'energia', 'solar', 'eletron'], () => local('eletrica')],
  [['moto', 'veicul', 'mecanic', 'automot'], () => local('veiculos')],
  [['confec', 'costura', 'moda', 'artesan'], () => local('costura')],
  [['recep', 'atendimento'], () => local('recepcao')],
  [['administ', 'gestao', 'rh', 'recursos humanos', 'logistic', 'comerc'], () => local('administrativo')],
  [['program', 'desenvolv', 'codigo'], () => local('programacao')],
  [['informat', 'tecnolog', 'excel', 'computa', 'digital'], () => local('informatica')],
  [['constru', 'pedreir', 'pintor', 'servico'], () => unsplash('photo-1504307651254-35680f356dfd')],
];

const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function courseImage(categoria = '', nome = ''): CourseImage {
  // O nome do curso decide primeiro; a categoria só desempata quando o nome não diz nada.
  const match = (text: string) => rules.find(([keywords]) => keywords.some(k => text.includes(k)));
  const rule = match(normalize(nome)) || match(normalize(categoria));
  return rule ? rule[1]() : local('gastronomia');
}

// Rotating photos for the home hero, in display order.
export const heroImages = ['beleza', 'gastronomia', 'eletrica', 'veiculos'].map(local);
