(() => {
    'use strict';
    const pending = new Map();
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    const copies = {
        en: {
            invalid: 'Check the form fields and try again.',
            wait: 'Please wait a moment before trying again.',
            conflict: 'The previous attempt had different details. Review the form and submit again to start a new enquiry.',
            unavailable: 'We could not confirm receipt. Try again with the same details or call +372 5683 1391. Reference: '
        },
        et: {
            invalid: 'Kontrolli vormi välju ja proovi uuesti.',
            wait: 'Palun oota veidi ja proovi uuesti.',
            conflict: 'Eelmise katse andmed erinesid. Kontrolli vormi ja saada uus päring.',
            unavailable: 'Me ei saanud päringu kättesaamist kinnitada. Proovi samade andmetega uuesti või helista +372 5683 1391. Viide: '
        },
        ru: {
            invalid: 'Проверьте поля формы и попробуйте ещё раз.',
            wait: 'Подождите немного и попробуйте ещё раз.',
            conflict: 'Предыдущая попытка содержала другие данные. Проверьте форму и отправьте новый запрос.',
            unavailable: 'Не удалось подтвердить получение. Повторите отправку с теми же данными или позвоните по номеру +372 5683 1391. Номер запроса: '
        }
    };
    document.querySelectorAll('#contact-form, #product-enquiry-form').forEach(form => {
        const trap = document.createElement('input');
        trap.name = 'website';
        trap.tabIndex = -1;
        trap.autocomplete = 'off';
        trap.setAttribute('aria-hidden', 'true');
        trap.style.cssText = 'position:absolute;left:-10000px;width:1px;height:1px';
        form.appendChild(trap);
    });
    function remember(type, id) {
        if (id) pending.set(type, id);
        else pending.delete(type);
        try {
            const slot = 'etr-enquiry:' + type;
            if (id) sessionStorage.setItem(slot, id);
            else sessionStorage.removeItem(slot);
        } catch { /* The in-memory key still works if browser storage is disabled. */ }
    }
    function keyFor(type) {
        let id = pending.get(type);
        if (!id) {
            try { id = sessionStorage.getItem('etr-enquiry:' + type); } catch { /* Storage is optional. */ }
        }
        id = uuid.test(id || '') ? id : crypto.randomUUID();
        remember(type, id);
        return id;
    }
    async function submit(type, payload) {
        const id = keyFor(type);
        const form = document.querySelector(type === 'contact' ? '#contact-form' : '#product-enquiry-form');
        const body = JSON.stringify({ type, payload, website: form?.elements.website?.value || '' });
        const failure = code => Object.assign(new Error('Enquiry submission failed'), { code, reference: id });
        let response;
        try {
            response = await fetch('/api/enquiries', {
                method: 'POST', redirect: 'error', signal: globalThis.AbortSignal?.timeout?.(20000),
                headers: { 'Content-Type': 'application/json', 'Idempotency-Key': id },
                body
            });
        } catch { throw failure('unavailable'); }
        let result;
        if (/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) {
            try { result = await response.json(); } catch { /* A missing receipt is an uncertain outcome. */ }
        }
        if (response.status === 202 && result?.accepted === true && uuid.test(result.reference || '')) {
            remember(type, null);
            return result.reference;
        }
        if (response.status === 409 && result?.code === 'key_conflict') {
            remember(type, null);
            throw failure('conflict');
        }
        if ([400, 413].includes(response.status)) throw failure('invalid');
        if (response.status === 429) throw failure('wait');
        throw failure('unavailable');
    }
    function errorMessage(error) {
        const copy = copies[document.documentElement.lang] || copies.en;
        if (['invalid', 'wait', 'conflict'].includes(error?.code)) return copy[error.code];
        return copy.unavailable.replace(/: $/, error?.reference ? ': ' + error.reference : '.');
    }
    window.ETRForms = Object.freeze({ submit, errorMessage });
})();
