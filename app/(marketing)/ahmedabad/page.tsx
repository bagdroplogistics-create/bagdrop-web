import type { Metadata } from 'next'
import { CityPage } from '@/components/inner/city-page'

export const metadata: Metadata = {
  title: 'Excess Baggage Delivery Service in Ahmedabad',
  description: 'Bagdrop offers door-to-door excess baggage delivery in Ahmedabad. Pick up from your home or office — delivered to Ahmedabad Airport (AMD/SVPI) or any city in India. Save 40–60% vs airline fees.',
  alternates: {
    canonical: 'https://www.bagdrop.co/ahmedabad',
  },
  keywords: [
    'excess baggage delivery service ahmedabad',
    'luggage delivery service ahmedabad',
    'baggage delivery ahmedabad airport',
    'door to door luggage delivery ahmedabad',
    'excess baggage ahmedabad',
    'luggage transport service ahmedabad',
    'airport baggage delivery ahmedabad',
    'baggage pickup ahmedabad',
    'send luggage ahmedabad',
    'bagdrop ahmedabad',
    'AMD airport baggage delivery',
    'SVPI airport luggage service',
    'sardar vallabhbhai patel airport baggage',
    'excess baggage gujarat',
  ],
  openGraph: {
    title: 'Excess Baggage Delivery Service in Ahmedabad — Bagdrop',
    description: 'Door-to-door baggage pickup & delivery in Ahmedabad. Home to airport, airport to home, or intercity. Fully insured. Book in 2 minutes.',
    url: 'https://www.bagdrop.co/ahmedabad',
  },
}

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Service',
      '@id': 'https://www.bagdrop.co/ahmedabad#service',
      name: 'Excess Baggage Delivery Service in Ahmedabad',
      description: 'Door-to-door baggage pickup and delivery in Ahmedabad. We collect from your home or hotel and deliver to Ahmedabad Airport (AMD/SVPI) — or from the airport directly to your doorstep anywhere in Ahmedabad.',
      provider: {
        '@type': 'LocalBusiness',
        name: 'Bagdrop',
        url: 'https://www.bagdrop.co',
        telephone: '+916357115711',
        email: 'info@bagdrop.co',
        areaServed: {
          '@type': 'City',
          name: 'Ahmedabad',
          containedInPlace: { '@type': 'State', name: 'Gujarat' },
        },
      },
      serviceType: 'Baggage Delivery',
      areaServed: { '@type': 'City', name: 'Ahmedabad' },
    },
    {
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'Does Bagdrop operate in Ahmedabad?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. Bagdrop provides door-to-door baggage delivery across all of Ahmedabad, covering areas like Satellite, Prahlad Nagar, Maninagar, Navrangpura, Bopal, Thaltej, SG Highway, Chandkheda, and more. We serve Sardar Vallabhbhai Patel International Airport (AMD/SVPI).',
          },
        },
        {
          '@type': 'Question',
          name: 'How much does excess baggage delivery cost in Ahmedabad?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Bagdrop pricing in Ahmedabad is significantly lower than airline excess fees. Customers typically save 40–60%. Book online to get your exact price by route and bag count.',
          },
        },
        {
          '@type': 'Question',
          name: 'Which areas in Ahmedabad do you cover for baggage pickup?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'We cover all of Ahmedabad including Satellite, Prahlad Nagar, Maninagar, Navrangpura, Bopal, Thaltej, SG Highway, Chandkheda, Vastrapur, Bodakdev, CG Road, Ambawadi, Gota, and Motera.',
          },
        },
        {
          '@type': 'Question',
          name: 'Do you deliver from Ahmedabad Airport to home?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. Our Airport-to-Doorstep service collects your bags at Sardar Vallabhbhai Patel International Airport (AMD) and delivers them directly to your home, hotel, or office anywhere in Ahmedabad.',
          },
        },
        {
          '@type': 'Question',
          name: 'Which cities can I send luggage to from Ahmedabad?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'From Ahmedabad, Bagdrop delivers to Mumbai, Delhi, Vadodara, Surat, Goa, Rajkot, Udaipur, Jaipur, and other major cities across India.',
          },
        },
      ],
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.bagdrop.co' },
        { '@type': 'ListItem', position: 2, name: 'Ahmedabad Baggage Delivery', item: 'https://www.bagdrop.co/ahmedabad' },
      ],
    },
  ],
}

export default function AhmedabadPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <CityPage
        city='Ahmedabad'
        badge='Now serving Ahmedabad'
        title={['Excess Baggage Delivery', 'Service in Ahmedabad']}
        lead='Door-to-door luggage pickup and delivery across Ahmedabad. We collect from your home, office, or hotel — and deliver to AMD Airport (SVPI), or directly to any city in India.'
        promise='Save 40–60% vs airline excess fees.'
        image="/images/corporate-airport.jpg"
        imagePos="center 22%"
        stats={[
              { stat: '₹50,000', label: 'Insurance cover per bag' },
              { stat: '40–60%', label: 'Savings vs airline fees' },
              { stat: '24 hrs', label: 'Advance booking required' },
              { stat: '2–5', label: 'Working days, minimum delivery time' },
            ]}
        services={{ heading: 'Our Services in Ahmedabad', sub: 'Three ways we handle your luggage in Ahmedabad', items: [
                {
                  title: 'Doorstep → Ahmedabad Airport',
                  desc: 'Flying out of AMD? We pick up your bags from your home or hotel anywhere in Ahmedabad and deliver them to Sardar Vallabhbhai Patel International Airport (SVPI) before your flight.',
                },
                {
                  title: 'Ahmedabad Airport → Doorstep',
                  desc: 'Just landed at AMD? We collect your bags at SVPI arrivals and deliver them directly to your home, hotel, or office anywhere in Ahmedabad — no carousel, no hassle.',
                },
                {
                  title: 'Ahmedabad → Any City',
                  desc: 'Sending bags to Mumbai, Delhi, Goa, or Vadodara? Our intercity service picks up in Ahmedabad and delivers door-to-door at your destination across India.',
                },
              ] }}
        areas={{ heading: 'Areas We Cover in Ahmedabad', sub: 'We pick up and deliver across all major localities in Ahmedabad', note: '— we cover all of Ahmedabad city and GIFT City.', items: [
                'Satellite', 'Prahlad Nagar', 'Maninagar', 'Navrangpura',
                'Bopal', 'Thaltej', 'SG Highway', 'Chandkheda',
                'Vastrapur', 'Bodakdev', 'CG Road', 'Ambawadi',
                'Gota', 'Motera', 'Paldi', 'Ellis Bridge',
              ] }}
        routes={{ heading: 'Popular Routes from Ahmedabad', sub: 'Send luggage from Ahmedabad to any major city', items: [
                { from: 'Ahmedabad', to: 'Mumbai', time: '2–5 working days' },
                { from: 'Ahmedabad', to: 'Delhi', time: '2–5 working days' },
                { from: 'Ahmedabad', to: 'Goa', time: '2–5 working days' },
                { from: 'Ahmedabad', to: 'Vadodara', time: 'Same day' },
                { from: 'Ahmedabad', to: 'Surat', time: 'Same day' },
                { from: 'Ahmedabad', to: 'Udaipur', time: '2–5 working days' },
                { from: 'Mumbai', to: 'Ahmedabad', time: '2–5 working days' },
                { from: 'Delhi', to: 'Ahmedabad', time: '2–5 working days' },
                { from: 'Goa', to: 'Ahmedabad', time: '2–5 working days' },
              ] }}
        how={{ heading: 'How It Works in Ahmedabad', sub: 'From booking to delivery in 4 steps', steps: [
                { title: 'Book Online', desc: 'Select your route, bag count, and pickup slot. Takes under 2 minutes on our website.' },
                { title: 'We Pick Up', desc: 'Our Ahmedabad executive arrives at your address on time. We photograph and tag your bags.' },
                { title: 'In Transit', desc: 'You get WhatsApp and email updates as your bags move. Full tracking at every step.' },
                { title: 'Delivered', desc: 'Bags arrive at your destination — before you do, or at the time you choose.' },
              ] }}
        faqs={[
                {
                  q: 'Does Bagdrop operate in Ahmedabad?',
                  a: 'Yes. Bagdrop operates across all of Ahmedabad city including Satellite, SG Highway, Navrangpura, Maninagar, Bopal, Thaltej, Chandkheda, and surrounding areas. We serve Sardar Vallabhbhai Patel International Airport (AMD/SVPI).',
                },
                {
                  q: 'How much does excess baggage delivery cost in Ahmedabad?',
                  a: 'Pricing depends on your route and bag count. On average, customers save 40–60% compared to airline excess fees. Book online to get your exact price instantly.',
                },
                {
                  q: 'How early should I book before my Ahmedabad flight?',
                  a: 'We recommend booking at least 24 hours before your flight. For urgent same-day pickup, WhatsApp us and we will try to accommodate.',
                },
                {
                  q: 'Do you collect bags from Ahmedabad Airport (AMD) to home?',
                  a: 'Yes. Our Airport-to-Doorstep service meets you at SVPI arrivals and delivers your bags to any address in Ahmedabad — skip the carousel and leave the airport hands-free.',
                },
                {
                  q: 'Is my luggage insured during delivery?',
                  a: 'Yes. Every bag is covered with ₹50,000 standard insurance. We photograph bags at pickup for documentation. High-value upgrades available on request.',
                },
                {
                  q: 'Which cities can I send luggage to from Ahmedabad?',
                  a: 'From Ahmedabad, we deliver to Mumbai, Delhi, Vadodara, Surat, Goa, Udaipur, Jaipur, Rajkot, and other major cities across India.',
                },
              ]}
        faqHeading='Frequently Asked Questions — Ahmedabad'
        cta={{ title: 'Ready to travel light from Ahmedabad?', body: 'Book your baggage delivery in Ahmedabad in under 2 minutes. We handle the bags. You enjoy the journey.' }}
      />
    </>
  )
}
