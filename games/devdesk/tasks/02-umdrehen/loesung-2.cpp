#include <string>

std::string umdrehen(const std::string& text) {
    std::string ergebnis;
    for (int i = static_cast<int>(text.size()) - 1; i >= 0; --i) {
        ergebnis += text[i];
    }
    return ergebnis;
}
