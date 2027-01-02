import type { Metadata } from 'next'
import { CityPage } from '@/components/inner/city-page'

export const metadata: Metadata = {
  title: 'Excess Baggage Delivery Service in Delhi',
  description: 'Bagdrop offers door-to-door excess baggage delivery in Delhi. Pick up from your home or office — delivered to Delhi Airport (DEL/IGI) or any city in India. Save 40–60% vs airline fees.',
  alternates: {
    canonical: 'https://www.bagdrop.co/delhi',
  },
  keywords: [
    'excess baggage delivery service delhi',
    'luggage delivery service delhi',
    'baggage delivery delhi airport',
    'door to door luggage delivery delhi',
    'excess baggage delhi',
    'luggage transport service delhi',
    'airport baggage delivery delhi',
    'baggage pickup delhi',
    'send luggage delhi',
    'bagdrop delhi',
    'IGI airport baggage delivery',
    'indira gandhi airport luggage service',
    'DEL airport baggage',
    'excess baggage new delhi',
  ],
  openGraph: {
    title: 'Excess Baggage Delivery Service in Delhi — Bagdrop',
    description: 'Door-to-door baggage pickup & delivery in Delhi. Home to airport, airport to home, or intercity. Fully insured. Book in 2 minutes.',
    url: 'https://www.bagdrop.co/delhi',
  },
}

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Service',
      '@id': 'https://www.bagdrop.co/delhi#service',
      name: 'Excess Baggage Delivery Service in Delhi',
      description: 'Door-to-door baggage pickup and delivery in Delhi. We collect from your home or hotel and deliver to Indira Gandhi International Airport (DEL/IGI) — or from the airport directly to your doorstep anywhere in Delhi NCR.',
      provider: {
        '@type': 'LocalBusiness',
        name: 'Bagdrop',
        url: 'https://www.bagdrop.co',
        telephone: '+916357115711',
        email: 'info@bagdrop.co',
        areaServed: {
          '@type': 'City',
          name: 'Delhi',
          containedInPlace: { '@type': 'State', name: 'Delhi' },
        },
      },
      serviceType: 'Baggage Delivery',
      areaServed: { '@type': 'City', name: 'Delhi' },
    },
    {
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'Does Bagdrop operate in Delhi?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. Bagdrop provides door-to-door baggage delivery across Delhi NCR, covering areas like Connaught Place, South Delhi, Dwarka, Rohini, Noida, Gurgaon, Faridabad, and more. We serve Indira Gandhi International Airport (DEL/IGI) — both Terminal 1 and Terminal 3.',
          },
        },
        {
          '@type': 'Question',
          name: 'How much does excess baggage delivery cost in Delhi?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Bagdrop pricing in Delhi is significantly lower than airline excess fees. Customers typically save 40–60%. Book online to see your exact price by route.',
          },
        },
        {
          '@type': 'Question',
          name: 'Which areas in Delhi do you cover for baggage pickup?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'We cover all of Delhi NCR including Connaught Place, South Delhi, Dwarka, Rohini, Janakpuri, Karol Bagh, Lajpat Nagar, Greater Kailash, Vasant Kunj, Noida, Gurgaon, and Faridabad.',
          },
        },
        {
          '@type': 'Question',
          name: 'Do you deliver from Delhi Airport (IGI) to home?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. Our Airport-to-Doorstep service collects your bags at IGI Airport (T1 or T3) upon arrival and delivers them directly to your home, hotel, or office anywhere in Delhi NCR.',
          },
        },
        {
          '@type': 'Question',
          name: 'Which cities can I send luggage to from Delhi?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'From Delhi, Bagdrop delivers to Mumbai, Ahmedabad, Vadodara, Goa, Jaipur, Udaipur, Bangalore, and other major cities across India.',
          },
        },
      ],
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.bagdrop.co' },
        { '@type': 'ListItem', position: 2, name: 'Delhi Baggage Delivery', item: 'https://www.bagdrop.co/delhi' },
      ],
    },
  ],
}

export default function DelhiPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <CityPage
        city='Delhi'
        badge='Now serving Delhi NCR'
        title={['Excess Baggage Delivery', 'Service in Delhi']}
        lead='Door-to-door luggage pickup and delivery across Delhi NCR. We collect from your home, office, or hotel — and deliver to IGI Airport (DEL), or directly to any city in India.'
        promise='Save 40–60% vs airline excess fees.'
        image="/images/web-slider.jpg"
        imagePos="center"
        stats={[
              { stat: '₹50,000', label: 'Insurance cover per bag' },
              { stat: '40–60%', label: 'Savings vs airline fees' },
              { stat: '24 hrs', label: 'Advance booking required' },
              { stat: '2–5', label: 'Working days, minimum delivery time' },
            ]}
        services={{ heading: 'Our Services in Delhi', sub: 'Three ways we handle your luggage in Delhi', items: [
                {
                  title: 'Doorstep → Delhi IGI Airport',
                  desc: 'Flying out of IGI? We pick up your bags from anywhere in Delhi NCR and deliver them to Indira Gandhi International Airport (T1 or T3) before your flight.',
                },
                {
                  title: 'Delhi Airport → Doorstep',
                  desc: 'Just landed at IGI? We collect your bags at arrivals and deliver them directly to your home, hotel, or office anywhere in Delhi NCR — skip the carousel entirely.',
                },
                {
                  title: 'Delhi → Any City',
                  desc: 'Sending bags to Mumbai, Ahmedabad, Goa, or Udaipur? Our intercity service picks up in Delhi and delivers door-to-door at your destination.',
                },
              ] }}
        areas={{ heading: 'Areas We Cover in Delhi NCR', sub: 'We pick up and deliver across all major localities in Delhi and NCR', note: '— we cover all of Delhi NCR.', items: [
                'Connaught Place', 'South Delhi', 'Dwarka', 'Rohini',
                'Janakpuri', 'Karol Bagh', 'Lajpat Nagar', 'Greater Kailash',
                'Vasant Kunj', 'Saket', 'Hauz Khas', 'Pitampura',
                'Noida', 'Gurgaon', 'Faridabad', 'Ghaziabad',
              ] }}
        routes={{ heading: 'Popular Routes from Delhi', sub: 'Send luggage from Delhi to any major city', items: [
                { from: 'Delhi', to: 'Mumbai', time: '2–5 working days' },
                { from: 'Delhi', to: 'Ahmedabad', time: '2–5 working days' },
                { from: 'Delhi', to: 'Goa', time: '2–5 working days' },
                { from: 'Delhi', to: 'Vadodara', time: '2–5 working days' },
                { from: 'Delhi', to: 'Udaipur', time: '2–5 working days' },
                { from: 'Delhi', to: 'Jaipur', time: 'Same day' },
                { from: 'Mumbai', to: 'Delhi', time: '2–5 working days' },
                { from: 'Ahmedabad', to: 'Delhi', time: '2–5 working days' },
                { from: 'Goa', to: 'Delhi', time: '2–5 working days' },
              ] }}
        how={{ heading: 'How It Works in Delhi', sub: 'From booking to delivery in 4 steps', steps: [
                { title: 'Book Online', desc: 'Select your route, bag count, and pickup slot. Takes under 2 minutes on our website.' },
                { title: 'We Pick Up', desc: 'Our Delhi executive arrives at your address on time. We photograph and tag your bags at pickup.' },
                { title: 'In Transit', desc: 'You get WhatsApp and email updates as your bags move. Full tracking at every step.' },
                { title: 'Delivered', desc: 'Bags arrive at your destination — before you do, or at the time you choose.' },
              ] }}
        faqs={[
                {
                  q: 'Does Bagdrop operate in Delhi?',
                  a: 'Yes. Bagdrop operates across all of Delhi NCR including South Delhi, Dwarka, Rohini, Noida, Gurgaon, Faridabad, and all other major localities. We serve IGI Airport — both Terminal 1 (domestic) and Terminal 3 (international).',
                },
                {
                  q: 'How much does excess baggage delivery cost in Delhi?',
                  a: 'Pricing depends on your route and bag count. On average, customers save 40–60% compared to airline excess fees. Book online to get your exact price instantly.',
                },
                {
                  q: 'How early should I book before my Delhi flight?',
                  a: 'We recommend booking at least 24 hours before your flight. For urgent same-day pickup, WhatsApp us and we will try to accommodate.',
                },
                {
                  q: 'Do you collect bags from Delhi Airport (IGI) to home?',
                  a: 'Yes. Our Airport-to-Doorstep service meets you at IGI arrivals (T1 or T3) and delivers your bags to any address in Delhi NCR — so you skip the carousel and leave the airport free.',
                },
                {
                  q: 'Is my luggage insured during delivery?',
                  a: 'Yes. Every bag is covered with ₹50,000 standard insurance. We photograph bags at pickup for documentation. High-value upgrades are available on request.',
                },
                {
                  q: 'Which cities can I send luggage to from Delhi?',
                  a: 'From Delhi, we deliver to Mumbai, Ahmedabad, Vadodara, Goa, Jaipur, Udaipur, Bangalore, and other major cities across India.',
                },
              ]}
        faqHeading='Frequently Asked Questions — Delhi'
        cta={{ title: 'Ready to travel light from Delhi?', body: 'Book your baggage delivery in Delhi in under 2 minutes. We handle the bags. You enjoy the journey.' }}
      />
    </>
  )
}
