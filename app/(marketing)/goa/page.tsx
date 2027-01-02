import type { Metadata } from 'next'
import { CityPage } from '@/components/inner/city-page'

export const metadata: Metadata = {
  title: 'Excess Baggage Delivery Service in Goa',
  description: 'Bagdrop offers door-to-door excess baggage delivery in Goa. Pick up from your villa or hotel — delivered to Goa Airport (GOI/Dabolim or Mopa) or any city in India. Perfect for weddings, holidays & NRI travel.',
  alternates: {
    canonical: 'https://www.bagdrop.co/goa',
  },
  keywords: [
    'excess baggage delivery service goa',
    'luggage delivery service goa',
    'baggage delivery goa airport',
    'door to door luggage delivery goa',
    'excess baggage goa',
    'luggage transport service goa',
    'airport baggage delivery goa',
    'baggage pickup goa',
    'send luggage goa',
    'bagdrop goa',
    'dabolim airport baggage delivery',
    'mopa airport luggage service',
    'GOI airport baggage',
    'destination wedding baggage goa',
    'goa hotel luggage delivery',
  ],
  openGraph: {
    title: 'Excess Baggage Delivery Service in Goa — Bagdrop',
    description: 'Door-to-door baggage pickup & delivery in Goa. Villa to airport, airport to hotel, or intercity. Ideal for weddings, holidays & NRI travel. Book in 2 minutes.',
    url: 'https://www.bagdrop.co/goa',
  },
}

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Service',
      '@id': 'https://www.bagdrop.co/goa#service',
      name: 'Excess Baggage Delivery Service in Goa',
      description: 'Door-to-door baggage pickup and delivery in Goa. We collect from your villa, hotel, or home and deliver to Goa Airport (GOI/Dabolim or Mopa) — or from the airport directly to your accommodation.',
      provider: {
        '@type': 'LocalBusiness',
        name: 'Bagdrop',
        url: 'https://www.bagdrop.co',
        telephone: '+916357115711',
        email: 'info@bagdrop.co',
        areaServed: {
          '@type': 'State',
          name: 'Goa',
          containedInPlace: { '@type': 'Country', name: 'India' },
        },
      },
      serviceType: 'Baggage Delivery',
      areaServed: { '@type': 'State', name: 'Goa' },
    },
    {
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'Does Bagdrop operate in Goa?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. Bagdrop provides door-to-door baggage delivery across Goa, covering North Goa (Calangute, Baga, Anjuna, Panaji, Mapusa), South Goa (Colva, Benaulim, Palolem, Margao), and inland areas. We serve both Dabolim Airport (GOI) and Mopa International Airport (MOPA).',
          },
        },
        {
          '@type': 'Question',
          name: 'Is Bagdrop useful for destination weddings in Goa?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Absolutely. Bagdrop is the ideal solution for destination weddings in Goa. We collect bags from guests across Mumbai, Delhi, Ahmedabad, and other cities, and deliver them directly to the wedding venue or hotel in Goa — so guests travel light and arrive stress-free. We also handle return logistics after the wedding.',
          },
        },
        {
          '@type': 'Question',
          name: 'Do you pick up from hotels and villas in Goa?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. We pick up from any hotel, resort, villa, or private address in Goa. Whether you are at a beachfront property in North Goa or a heritage villa in South Goa, we come to you.',
          },
        },
        {
          '@type': 'Question',
          name: 'Do you deliver from Goa Airport to my hotel?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. Our Airport-to-Hotel service collects your bags at Dabolim (GOI) or Mopa Airport arrivals and delivers them directly to your hotel, resort, or villa anywhere in Goa — start your holiday immediately.',
          },
        },
        {
          '@type': 'Question',
          name: 'Which cities can I send luggage to from Goa?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'From Goa, Bagdrop delivers to Mumbai, Delhi, Ahmedabad, Vadodara, Pune, Bangalore, and other major cities across India.',
          },
        },
      ],
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.bagdrop.co' },
        { '@type': 'ListItem', position: 2, name: 'Goa Baggage Delivery', item: 'https://www.bagdrop.co/goa' },
      ],
    },
  ],
}

export default function GoaPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <CityPage
        city='Goa'
        badge='Now serving Goa'
        title={['Excess Baggage Delivery', 'Service in Goa']}
        lead='Door-to-door luggage pickup and delivery across Goa. We collect from your hotel, villa, or home — and deliver to Goa Airport (Dabolim or Mopa), or directly to any city in India.'
        promise='Ideal for weddings, holidays & NRI travel.'
        image="/images/wedding-slide.jpg"
        imagePos="center"
        stats={[
              { stat: '₹50,000', label: 'Insurance cover per bag' },
              { stat: '40–60%', label: 'Savings vs airline fees' },
              { stat: '24 hrs', label: 'Advance booking required' },
              { stat: '2–5', label: 'Working days, minimum delivery time' },
            ]}
        services={{ heading: 'Our Services in Goa', sub: 'Four ways we handle your luggage in Goa', items: [
                {
                  title: 'Hotel/Villa → Airport',
                  desc: 'We collect your bags from your hotel, resort, or villa in Goa and deliver to Dabolim (GOI) or Mopa Airport before your flight.',
                },
                {
                  title: 'Goa Airport → Hotel',
                  desc: 'Land at Dabolim or Mopa and head straight to the beach — we deliver your bags to your hotel or villa so you arrive free.',
                },
                {
                  title: 'City → Goa Wedding',
                  desc: 'Guests flying in from Mumbai, Delhi, or Ahmedabad? We collect their bags in their city and deliver to the wedding venue in Goa.',
                },
                {
                  title: 'Goa → Any City',
                  desc: 'Sending bags home from Goa? Our intercity service picks up from your Goa address and delivers door-to-door across India.',
                },
              ] }}
        areas={{ heading: 'Areas We Cover in Goa', sub: 'We pick up and deliver across North Goa, South Goa, and inland areas', note: '— we cover all of Goa state.', items: [
                'Calangute', 'Baga', 'Anjuna', 'Panaji',
                'Mapusa', 'Vagator', 'Morjim', 'Candolim',
                'Colva', 'Benaulim', 'Palolem', 'Margao',
                'Vasco', 'Dabolim', 'Old Goa', 'Ponda',
              ] }}
        routes={{ heading: 'Popular Routes from Goa', sub: 'Send luggage from Goa to any major city', items: [
                { from: 'Goa', to: 'Mumbai', time: '2–5 working days' },
                { from: 'Goa', to: 'Delhi', time: '2–5 working days' },
                { from: 'Goa', to: 'Ahmedabad', time: '2–5 working days' },
                { from: 'Goa', to: 'Bangalore', time: '2–5 working days' },
                { from: 'Goa', to: 'Pune', time: '2–5 working days' },
                { from: 'Goa', to: 'Vadodara', time: '2–5 working days' },
                { from: 'Mumbai', to: 'Goa', time: '2–5 working days' },
                { from: 'Delhi', to: 'Goa', time: '2–5 working days' },
                { from: 'Ahmedabad', to: 'Goa', time: '2–5 working days' },
              ] }}
        how={{ heading: 'How It Works in Goa', sub: 'From booking to delivery in 4 steps', steps: [
                { title: 'Book Online', desc: 'Select your route, bag count, and pickup slot. Takes under 2 minutes on our website.' },
                { title: 'We Pick Up', desc: 'Our Goa executive arrives at your hotel, villa, or address on time. Bags are tagged and photographed.' },
                { title: 'In Transit', desc: 'You get WhatsApp and email updates as your bags move. Full tracking at every step.' },
                { title: 'Delivered', desc: 'Bags arrive at your destination — before you do, or at the time you choose.' },
              ] }}
        faqs={[
                {
                  q: 'Does Bagdrop operate in Goa?',
                  a: 'Yes. Bagdrop operates across all of Goa — North Goa (Calangute, Baga, Anjuna, Panaji, Mapusa) and South Goa (Colva, Benaulim, Palolem, Margao). We serve both Dabolim Airport (GOI) and Mopa International Airport.',
                },
                {
                  q: 'Is Bagdrop useful for destination weddings in Goa?',
                  a: 'Absolutely. We specialize in destination wedding baggage logistics. We collect bags from guests across India — Mumbai, Delhi, Ahmedabad — and deliver directly to your Goa wedding venue or hotel. We also handle return dispatch after the event.',
                },
                {
                  q: 'Do you pick up from hotels and villas in Goa?',
                  a: 'Yes. We pick up from any hotel, resort, villa, or private address in Goa. We come to your accommodation — no need to drag bags to the airport.',
                },
                {
                  q: 'Do you deliver from Goa Airport to my hotel?',
                  a: 'Yes. Our Airport-to-Hotel service collects bags at Dabolim (GOI) or Mopa arrivals and delivers to your hotel, resort, or villa anywhere in Goa — start your holiday or wedding immediately.',
                },
                {
                  q: 'Is my luggage insured during delivery?',
                  a: 'Yes. Every bag is covered with ₹50,000 standard insurance. We photograph bags at pickup for documentation. High-value upgrades are available on request.',
                },
                {
                  q: 'Which cities can I send luggage to from Goa?',
                  a: 'From Goa, we deliver to Mumbai, Delhi, Ahmedabad, Vadodara, Pune, Bangalore, and other major cities across India.',
                },
              ]}
        faqHeading='Frequently Asked Questions — Goa'
        cta={{ title: 'Ready to travel light in Goa?', body: 'Book your baggage delivery in Goa in under 2 minutes. We handle the bags. You enjoy the beach.' }}
        wedding={{ title: 'Planning a wedding in Goa?', body: 'We handle baggage logistics for all your guests — multi-city pickups, venue delivery, and return dispatch. White-glove service from booking to the last bag.', link: 'See Wedding Logistics' }}
      />
    </>
  )
}
