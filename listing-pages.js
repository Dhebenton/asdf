(() => {
    'use strict';

    const page = window.location.pathname.split('/').pop();
    const configs = {
        'all-products.html': {
            headingKey: 'allEquipmentHeading',
            heading: 'All Equipment',
            cards: []
        },
        'service-warranty.html': { headingKey: 'servicePageHeading', heading: 'Service & Warranty', cards: [] },
        'financing-options.html': { headingKey: 'financingPageHeading', heading: 'Financing Options', cards: [] },
        'trade-in-options.html': { headingKey: 'tradeInPageHeading', heading: 'Trade-In Options', cards: [] },
        'contact.html': { headingKey: 'contactPageHeading', heading: 'Contact Us', cards: [] },
        'product-page.html': { headingKey: 'allEquipmentHeading', heading: 'Equipment', cards: [] },
        'categories.html': {
            headingKey: 'allCategoriesHeading',
            heading: 'All Categories',
            cards: [
                ['categoryExcavators', 'categoryExcavatorsDescription', '/pages/all-products.html?category=excavators'],
                ['categoryLoaders', 'categoryLoadersDescription', '/pages/all-products.html?category=loaders'],
                ['categoryUtvs', 'categoryUtvsDescription', '/pages/all-products.html?category=utvs'],
                ['categoryAtvs', 'categoryAtvsDescription', '/pages/all-products.html?category=atvs'],
                ['categoryWoodworking', 'categoryWoodworkingDescription', '/pages/all-products.html?category=woodworking'],
                ['categoryGenerators', 'categoryGeneratorsDescription', '/pages/all-products.html?category=generators'],
                ['categoryCompressors', 'categoryCompressorsDescription', '/pages/all-products.html?category=compressors'],
                ['categoryGrasshoppers', 'categoryGrasshoppersDescription', '/pages/all-products.html?category=ground-reinforcement'],
                ['categoryAccessRamps', 'categoryAccessRampsDescription', '/pages/all-products.html?category=access-ramps'],
                ['categoryProtectionMats', 'categoryProtectionMatsDescription', '/pages/all-products.html?category=protection-mats'],
                ['categoryBulldozers', 'categoryBulldozersDescription', '/pages/all-products.html?category=bulldozers'],
                ['categoryForklifts', 'categoryForkliftsDescription', '/pages/all-products.html?category=forklifts'],
                ['categoryCompactors', 'categoryCompactorsDescription', '/pages/all-products.html?category=compactors'],
                ['categoryMotorGraders', 'categoryMotorGradersDescription', '/pages/all-products.html?category=motor-graders']
            ]
        },
        'all-industries.html': {
            headingKey: 'allIndustriesHeading',
            heading: 'All Industries',
            cards: [
                ['industryConstruction', 'industryConstructionProducts', '/pages/all-products.html?industry=construction&categories=excavators,loaders,compressors,generators'],
                ['industryAgriculture', 'industryAgricultureProducts', '/pages/all-products.html?industry=agriculture&categories=loaders,atvs,utvs,access-ramps'],
                ['industryForestry', 'industryForestryProducts', '/pages/all-products.html?industry=forestry&categories=woodworking,loaders,utvs,generators'],
                ['industryInfrastructure', 'industryInfrastructureProducts', '/pages/all-products.html?industry=infrastructure&categories=excavators,compressors,generators,protection-mats'],
                ['industryLandscaping', 'industryLandscapingProducts', '/pages/all-products.html?industry=landscaping&categories=excavators,loaders,atvs,ground-reinforcement'],
                ['industryTransport', 'industryTransportProducts', '/pages/all-products.html?industry=transport&categories=loaders,utvs,access-ramps,protection-mats']
            ]
        },
        'all-brands.html': {
            headingKey: 'allBrandsHeading',
            heading: 'All Brands',
            cards: [
                [null, 'brandShantuiDescription', '/pages/all-products.html?brand=Shantui'],
                [null, 'brandHeraclesDescription', '/pages/all-products.html?brand=Heracles'],
                [null, 'brandLoncinDescription', '/pages/all-products.html?brand=Loncin'],
                [null, 'brandLantzmannDescription', '/pages/all-products.html?brand=Lantzmann'],
                [null, 'brandDanrecDescription', '/pages/all-products.html?brand=Danrec'],
                [null, 'brandBertzDescription', '/pages/all-products.html?brand=Bert%C5%BE'],
                [null, 'brandCastloadersDescription', '/pages/all-products.html?brand=Castloaders'],
                [null, 'brandAflatekDescription', '/pages/all-products.html?brand=Aflatek']
            ]
        }
    };
    const config = configs[page];
    if (!config) return;


    const breadcrumbs = document.querySelector('.breadcrumbs');
    const breadcrumbLinks = breadcrumbs?.querySelectorAll('a');
    if (breadcrumbLinks?.[0]) {
        breadcrumbLinks[0].href = '/';
        breadcrumbLinks[0].dataset.i18n = 'breadcrumbHome';
    }
    if (breadcrumbLinks?.[1]) {
        breadcrumbLinks[1].href = window.location.pathname;
        breadcrumbLinks[1].dataset.i18n = config.headingKey;
    }
    const heading = document.querySelector('.section-heading h1');
    if (heading) heading.dataset.i18n = config.headingKey;

    const cards = [...document.querySelectorAll('#categories-section > .card, #brands-grid-section > .filter-card')];
    cards.forEach((card, index) => {
        const item = config.cards[index];
        if (!item) return;
        const [titleKey, descriptionKey, href] = item;
        card.href = href;
        const title = card.querySelector(page === 'categories.html' ? 'span' : 'h3');
        const description = card.querySelector(page === 'categories.html' ? 'h3' : 'p');
        if (title && titleKey) title.dataset.i18n = titleKey;
        if (description) description.dataset.i18n = descriptionKey;
    });

    const ways = document.querySelector('#way-to-buy');
    if (ways) {
        const waysHeading = ways.querySelector('h2');
        if (waysHeading) waysHeading.dataset.i18n = 'waysHeading';
        const expert = ways.querySelector('.button-arrow');
        if (expert) {
            expert.href = '/pages/contact.html';
            expert.insertAdjacentHTML('beforeend', '<span data-i18n="speakExpert">Speak To An Expert</span>');
            [...expert.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).forEach(node => node.remove());
        }
        const waysCards = ways.querySelectorAll('.black-card');
        if (waysCards[0]) {
            waysCards[0].href = '/pages/trade-in-options.html';
            waysCards[0].querySelector('h3').dataset.i18n = 'tradeInTitle';
            waysCards[0].querySelector('p').dataset.i18n = 'tradeInText';
        }
        if (waysCards[1]) {
            waysCards[1].href = '/pages/financing-options.html';
            waysCards[1].querySelector('h3').dataset.i18n = 'financingTitle';
            waysCards[1].querySelector('p').dataset.i18n = 'financingText';
        }
    }

    const cta = document.querySelector('#call-to-action');
    if (cta) {
        cta.querySelector('h2').dataset.i18n = 'ctaHeading';
        const button = cta.querySelector('.button');
        button.href = '/pages/contact.html';
        button.dataset.i18n = 'speakExpert';
    }

})();
