#include <vector>

int summe(const std::vector<int>& werte) {
    int ergebnis = 0;
    for (std::size_t i = 0; i < werte.size(); ++i) {
        ergebnis += werte[i];
    }
    return ergebnis;
}
