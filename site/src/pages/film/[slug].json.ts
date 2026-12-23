import { cuts } from '../../film/cuts.ts'

export const getStaticPaths = () => Object.values(cuts).map(({ slug, text }) => ({ params: { slug }, props: { text } }))
export const GET = ({ props }: { props: { text: string } }) => new Response(props.text, { headers: { 'content-type': 'application/json' } })
