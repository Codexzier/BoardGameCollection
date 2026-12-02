#include <stdexcept>

class BankKonto {
public:
    void einzahlen(double betrag) {
        if (betrag <= 0) return;
        stand += betrag;
    }

    bool abheben(double betrag) {
        if (betrag <= 0 || betrag > stand) return false;
        stand -= betrag;
        return true;
    }

    double kontostand() const { return stand; }

private:
    double stand = 0.0;
};
