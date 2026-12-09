(() => {
    'use strict';

    window.ETREnquiries = {
        createSender() {
            let previousBody;
            let key;
            return async (type, payload) => {
                const body = JSON.stringify({ type, payload });
                if (body !== previousBody) {
                    previousBody = body;
                    key = crypto.randomUUID();
                }
                const response = await fetch('/api/enquiries', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
                    body,
                    signal: AbortSignal.timeout(25000)
                });
                if (response.status !== 202) throw new Error('Enquiry rejected');
                const receipt = await response.json();
                if (receipt.accepted !== true || typeof receipt.reference !== 'string') throw new Error('Invalid enquiry receipt');
                previousBody = undefined;
                return receipt;
            };
        },

        async encodeFiles(files) {
            if (files.length > 10 || files.reduce((total, file) => total + file.size, 0) > 3 * 1024 * 1024) {
                throw new Error('Enquiry files exceed the upload limit');
            }
            return Promise.all(files.map(file => new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onerror = reject;
                reader.onload = () => resolve({ name: file.name, data: reader.result.split(',')[1] });
                reader.readAsDataURL(file);
            })));
        }
    };
})();
