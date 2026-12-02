#include <stdexcept>

// Ein Bankkonto darf nicht überzogen werden.
class BankKonto {
public:
    // TODO: Kontostand privat speichern
    void einzahlen(double betrag) {
        // TODO
    }

    bool abheben(double betrag) {
        // TODO: false zurückgeben, wenn nicht genug Geld da ist
        return true;
    }

    double kontostand() const {
        return 0;
    }
};
