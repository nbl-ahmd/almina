import { HotelsPage, hotelsMetadata } from '../../../../components/local-pages';
export const generateMetadata = () => hotelsMetadata('en');
export default function Page() { return <HotelsPage locale="en" />; }
