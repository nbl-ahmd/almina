import { RasAlKhaimahPage, hubMetadata } from '../../../../components/local-pages';
// Arabic twin of /ras-al-khaimah. The proxy renders every /ar/ address in Arabic, whatever the language cookie says.
export const generateMetadata = () => hubMetadata('ar');
export default function Page() { return <RasAlKhaimahPage locale="ar" />; }
